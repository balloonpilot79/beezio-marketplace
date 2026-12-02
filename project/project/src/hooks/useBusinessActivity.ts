import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { DirectoryLocation } from '../utils/directoryLocation';

export type Activity = DirectoryLocation & {
  id: string; owner_user_id: string; title: string; description: string;
  starts_at: string; ends_at: string; image_url?: string | null;
  venue?: string; product_id?: string | null; beezio_exclusive?: boolean;
};

type Kind = 'events' | 'daily_deal' | 'featured' | 'deals';

export function useBusinessActivity(kind: Kind, state?: string, ownerId?: string) {
  const key = [kind, state, ownerId].join(':');
  const enabled = Boolean(state || ownerId || kind === 'deals' || kind === 'events' || kind === 'featured');
  const [result, setResult] = useState<{ key: string; rows: Activity[]; failed: boolean }>();
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setMinute(Math.floor(Date.now() / 60000)), 30000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const now = new Date().toISOString();
    const common = 'id,owner_user_id,title,description,city,state,zip,starts_at,ends_at,image_url';
    const query = kind === 'events'
      ? supabase.from('business_events').select(common + ',venue').eq('status', 'published')
      : supabase.from('business_promotions').select(common + ',product_id,beezio_exclusive')
        .in('placement', kind === 'deals' ? ['daily_deal', 'featured'] : [kind])
        .eq('cancelled', false).lte('starts_at', now);
    const scoped = ownerId ? query.eq('owner_user_id', ownerId) : state ? query.eq('state', state) : query;
    scoped.gt('ends_at', now).order('starts_at', { ascending: kind === 'events' }).limit(500)
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (!controller.signal.aborted) setResult({ key, rows: (data || []) as unknown as Activity[], failed: Boolean(error) });
      });
    return () => controller.abort();
  }, [kind, state, ownerId, key, minute, enabled]);
  if (!enabled) return { rows: [], loading: false, failed: false };
  const current = result?.key === key ? result : undefined;
  return { rows: current?.rows || [], loading: !current, failed: current?.failed ?? false };
}
