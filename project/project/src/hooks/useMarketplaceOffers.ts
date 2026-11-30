import { useEffect, useState } from 'react';
import { loadMarketplaceOffers, type MarketplaceOffer } from '../utils/marketplaceOffers';

export function useMarketplaceOffers(view: 'affiliate' | 'direct-deals') {
  const [offers, setOffers] = useState<MarketplaceOffer[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadMarketplaceOffers(view, controller.signal).then(value => {
      if (!controller.signal.aborted) setOffers(value);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load offers.');
    });
    return () => controller.abort();
  }, [view, attempt]);
  const retry = () => {
    setOffers(null);
    setError('');
    setAttempt(value => value + 1);
  };
  return { offers, error, retry };
}
