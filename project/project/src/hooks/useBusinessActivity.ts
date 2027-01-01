import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { isNetlifyDirectoryPreviewUrl, missingDirectoryPreviewView } from '../../shared/directoryPreviewFallback';
import { eventFields, promotionFields, type PublicActivity } from '../../shared/publicBusinessActivity';

import {currentPublicActivity,shouldRefreshPublicActivity} from '../utils/publicActivityRefresh';
export type Activity = PublicActivity;

type Kind = 'events' | 'daily_deal' | 'featured' | 'deals';

export function useBusinessActivity(kind: Kind, state?: string, ownerId?: string, active = true, city?: string) {
  const key = [kind, state, ownerId, city].join(':');
  const enabled = active && Boolean(state || ownerId || kind === 'deals' || kind === 'events' || kind === 'featured');
  const [result, setResult] = useState<{ key: string; rows: Activity[]; failed: boolean }>();
  const [clock, setClock] = useState(Date.now);
  const [refresh,setRefresh] = useState(0);
  const lastRequest = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    const tick=()=>{
      const now=Date.now();setClock(now);
      if(shouldRefreshPublicActivity(lastRequest.current,now,document.visibilityState!=='hidden')){
        lastRequest.current=now;setRefresh(v=>v+1);
      }
    };
    const timer=window.setInterval(tick,30_000);
    document.addEventListener('visibilitychange',tick);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    lastRequest.current=Date.now();
    const controller = new AbortController();
    const now = new Date().toISOString();
    const query = (legacy = false) => {
      const base = kind === 'events'
        ? supabase.from('business_events').select(eventFields).eq('status', 'published')
        : supabase.from(legacy ? 'business_promotions' : 'public_directory_promotions')
          .select(legacy ? promotionFields : promotionFields + ',placement,directory_spotlight_eligible')
          .in('placement', kind === 'deals' ? ['daily_deal', 'featured'] : [kind])
          .eq('cancelled', false).lte('starts_at', now);
      const scoped = ownerId ? base.eq('owner_user_id', ownerId) : state ? base.eq('state', state) : base;
      // County/state feeds may exceed the row cap; exact canonical town pages ask for their own city.
      const townScoped = city ? scoped.ilike('city', city.replace(/[\\%_*]/g, character => '\\' + character)) : scoped;
      return townScoped.gt('ends_at', now).order('starts_at', { ascending: kind === 'events' }).limit(500)
        .abortSignal(controller.signal);
    };
    void (async () => {
      let result = await query();
      if (!controller.signal.aborted && kind !== 'events' && missingDirectoryPreviewView(result.error)
        && isNetlifyDirectoryPreviewUrl(window.location.href)) {
        // No entitlement metadata comes from a legacy relation, so it cannot enter the spotlight.
        result = await query(true);
      }
      if (!controller.signal.aborted) {
        setResult({ key, rows: (result.data || []) as unknown as Activity[], failed: Boolean(result.error) });
      }
    })();
    return () => controller.abort();
  }, [kind, state, ownerId, key, refresh, enabled, city]);
  if (!enabled) return { rows: [], loading: false, failed: false };
  const current = result?.key === key ? result : undefined;
  return { rows: currentPublicActivity(current?.rows || [],kind,clock), loading: !current, failed: current?.failed ?? false };
}
