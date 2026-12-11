import { useEffect, useRef } from 'react';
import { mountDaytona } from './daytonaMarket.js';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';

import { pilotTowns, type PilotTown } from '../utils/pilotTowns';

export default function DaytonaMarket({ town, deals }: { town: PilotTown; deals: SpotlightCard[] }) {
  const [name, state] = pilotTowns[town];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host || host.shadowRoot) return;
    mountDaytona(host, { town, assetBase: '/daytona-market/', platformDeals: deals });
  }, [town, deals]);
  return <div data-daytona-market data-town={town} ref={ref}>
    <h1>{name}, {state}</h1>
    <a href={'/directory/' + state.toLowerCase() + '/' + town + '?view=directory'}>Browse the local business directory</a>
  </div>;
}
