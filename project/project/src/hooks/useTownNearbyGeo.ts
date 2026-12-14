import { useEffect, useState } from 'react';
import { loadMarketplaceGeo, type MarketplaceGeo } from '../utils/marketplaceNearby';

export function useTownNearbyGeo(enabled: boolean) {
  const [geo, setGeo] = useState<MarketplaceGeo | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void loadMarketplaceGeo().then(result => { if (mounted) setGeo(result); }).catch(() => {});
    return () => { mounted = false; };
  }, [enabled]);
  return geo;
}
