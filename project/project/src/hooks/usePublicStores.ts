import { publicReviewRead } from '../utils/publicReviewRead';
import { useEffect, useState } from 'react';

import type { BusinessDirectoryListing } from '../../shared/businessDirectoryListing';

export type PublicStore = { slug: string; storePath?: string; listingId?: string; name: string; description?: string; image: string | null; cover?: string; gallery?: string[]; productCount?: number; previews?: {id:string;title:string;image:string}[]; directory?: BusinessDirectoryListing; directoryOnly?: boolean; businessOwnerId?: string };

export function usePublicStores(enabled = true) {
  const [stores, setStores] = useState<PublicStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const response = await fetch('/.netlify/functions/public-stores', publicReviewRead({ signal: controller.signal }));
        if (!response.ok) throw new Error('Stores unavailable');
        const payload = await response.json();
        if (!Array.isArray(payload.stores)) throw new Error('Invalid directory');
        if (active) setStores(payload.stores.sort((a: PublicStore, b: PublicStore) => a.name.localeCompare(b.name)));
      } catch {
        if (active) setError(true);
      } finally {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [attempt, enabled]);
  return { stores, loading, error, retry: () => setAttempt(value => value + 1) };
}
