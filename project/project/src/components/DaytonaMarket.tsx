import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import TownTodaySpotlight, { type TownTodayListings } from './TownTodaySpotlight';
import TownFeaturedForLocation from './TownFeaturedShowcase';
import { findShoppingAreas } from '../utils/homeShoppingArea';
import { mountDaytona } from './daytonaMarket.js';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';

import { pilotTowns, type PilotTown } from '../utils/pilotTowns';

export default function DaytonaMarket({ town, deals, setMarketplaceTarget, setClassifiedTarget, spotlight }: { town: PilotTown; deals: SpotlightCard[]; spotlight?: TownTodayListings; setMarketplaceTarget?: (target: Element | null) => void; setClassifiedTarget?: (target: Element | null) => void }) {
  const [name, state] = pilotTowns[town];
  const ref = useRef<HTMLDivElement>(null);
  const area = useMemo(() => ({ city: name, state, zip: '' }), [name, state]);
  const [todayTarget, setTodayTarget] = useState<Element | null>(null);
  const [featuredTarget, setFeaturedTarget] = useState<Element | null>(null);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const root = host.shadowRoot || mountDaytona(host, { town, assetBase: '/daytona-market/', platformDeals: deals, findTowns: findShoppingAreas });
    setTodayTarget(root.querySelector('[data-town-today-spotlight]'));
    setFeaturedTarget(root.querySelector('[data-town-featured-mount]'));
    setMarketplaceTarget?.(root.querySelector('[data-town-marketplace-picks]'));
    setClassifiedTarget?.(root.querySelector('[data-town-classified-picks]'));
  }, [town, deals, setMarketplaceTarget, setClassifiedTarget]);
  return <div data-daytona-market data-town={town} ref={ref}>
    {todayTarget && spotlight && createPortal(<TownTodaySpotlight location={area} rows={spotlight} />, todayTarget)}
    {featuredTarget && createPortal(<TownFeaturedForLocation location={area} />, featuredTarget)}
    <h1>{name}, {state}</h1>
    <a href={'/directory/' + state.toLowerCase() + '/' + town + '?view=directory'}>Browse the local business directory</a>
  </div>;
}
