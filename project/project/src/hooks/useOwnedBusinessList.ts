import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

type ListState<T> = { ownerId: string; rows: T[]; loading: boolean; error: string };

export function useOwnedBusinessList<T>(
  ownerId: string | undefined,
  table: 'business_menu_items' | 'business_events' | 'business_promotions',
  fields: string,
  sort: string,
  ascending = true,
) {
  const [list, setList] = useState<ListState<T>>();
  const pending = useRef<AbortController>();
  const activeOwner = useRef<string>();

  const reload = useCallback(async () => {
    if (!ownerId || ownerId !== activeOwner.current) return;
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setList(previous => ({
      ownerId, rows: previous?.ownerId === ownerId ? previous.rows : [], loading: true, error: '',
    }));
    try {
      // These owner views include private drafts. Wait for the stored session
      // so a public-only response cannot be mistaken for the seller's list.
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (request.signal.aborted) return;
      if (sessionError) throw sessionError;
      if (session?.user.id !== ownerId) throw new Error('Your session changed. Sign in again or retry.');
      const { data, error } = await supabase.from(table).select(fields).eq('owner_user_id', ownerId)
        .order(sort, { ascending }).abortSignal(request.signal);
      if (error) throw error;
      if (!request.signal.aborted) setList({ ownerId, rows: (data ?? []) as unknown as T[], loading: false, error: '' });
    } catch (failure) {
      const error = (failure as Error)?.message || 'The list could not be loaded.';
      if (!request.signal.aborted) setList(current => current && { ...current, loading: false, error });
    }
  }, [ownerId, table, fields, sort, ascending]);

  useEffect(() => {
    activeOwner.current = ownerId;
    void reload();
    return () => {
      activeOwner.current = undefined;
      pending.current?.abort();
    };
  }, [ownerId, reload]);

  const current = list?.ownerId === ownerId ? list : undefined;
  return { rows: current?.rows ?? [], loading: current?.loading ?? Boolean(ownerId), error: current?.error ?? '', reload };
}
