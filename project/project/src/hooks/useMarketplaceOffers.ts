import { useEffect, useState } from 'react';
import { loadMarketplaceOffers, type MarketplaceOffer } from '../utils/marketplaceOffers';

export function useMarketplaceOffers(view: 'affiliate' | 'direct-deals', accountId?: string) {
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([view, accountId, attempt]);
  const enabled = view === 'direct-deals' || Boolean(accountId);
  const [result, setResult] = useState<{ key: string; offers: MarketplaceOffer[] | null; error: string }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    loadMarketplaceOffers(view, controller.signal, accountId).then(offers => {
      if (!controller.signal.aborted) setResult({ key, offers, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted) {
        setResult({ key, offers: null, error: error instanceof Error ? error.message : 'Could not load offers.' });
      }
    });
    return () => controller.abort();
  }, [view, key, enabled, accountId]);
  const current = enabled && result?.key === key ? result : undefined;
  return {
    offers: current?.offers ?? null,
    error: current?.error ?? '',
    retry: () => setAttempt(value => value + 1),
  };
}
