import { useEffect, useRef } from 'react';
import { mountDaytona } from './daytonaMarket.js';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';

import { pilotTowns, type PilotTown } from '../utils/pilotTowns';

export default function DaytonaMarket({ town, deals, setMarketplaceTarget }: { town: PilotTown; deals: SpotlightCard[]; setMarketplaceTarget?: (target: Element | null) => void }) {
  const [name, state] = pilotTowns[town];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host || host.shadowRoot) return;
    const root = mountDaytona(host, { town, assetBase: '/daytona-market/', platformDeals: deals });
    setMarketplaceTarget?.(root.querySelector('[data-orlando-marketplace-picks]'));
  }, [town, deals, setMarketplaceTarget]);
  return <div data-daytona-market data-town={town} ref={ref}>
    <h1>{name}, {state}</h1>
    <a href={'/directory/' + state.toLowerCase() + '/' + town + '?view=directory'}>Browse the local business directory</a>
  </div>;
}
