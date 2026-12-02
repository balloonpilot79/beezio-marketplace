import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { eventFields, promotionFields, type PublicActivity } from '../../shared/publicBusinessActivity';

export type Activity = PublicActivity;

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
    const query = kind === 'events'
      ? supabase.from('business_events').select(eventFields).eq('status', 'published')
      : supabase.from('business_promotions').select(promotionFields)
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
