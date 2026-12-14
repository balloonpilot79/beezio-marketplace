import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Listing } from '../../shared/classifiedListings';

export function useClassifiedQuery(
  procedure: 'classified_search' | 'classified_featured' | 'classified_town_nearby' | 'classified_detail' | 'classified_store_inventory',
  params: Record<string, string | number | null | undefined> | null,
  refreshPeriod = 0,
) {
  const projection = procedure === 'classified_detail' ? '*' : procedure === 'classified_town_nearby' ? 'id,kind,title,price_cents,city,state,zip' :
    'id,owner_id,kind,category,title,price_cents,city,state,zip,details,photos,business_name,availability,featured_paid,featured_until';
  const key = params ? JSON.stringify(params) : '';
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; listings: Listing[]; error: string }>();
  useEffect(() => {
    if (!key || !refreshPeriod) return;
    const timer = window.setInterval(() => setRefresh(value => value + 1), refreshPeriod);
    return () => window.clearInterval(timer);
  }, [key, refreshPeriod]);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    void supabase.rpc(procedure, JSON.parse(key)).select(projection).abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted) setResult({ key, listings: (data || []) as unknown as Listing[], error: error?.message || '' });
    });
    return () => controller.abort();
  }, [procedure, projection, key, refresh]);
  const current = result?.key === key ? result : undefined;
  return { listings: current?.listings || [], loading: Boolean(key && !current), failed: Boolean(current?.error) };
}
