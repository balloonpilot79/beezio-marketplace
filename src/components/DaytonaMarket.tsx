import { useEffect, useRef } from 'react';
import { mountDaytona } from './daytonaMarket.js';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';

const towns = {
  'daytona-beach': ['Daytona Beach', 'FL'], orlando: ['Orlando', 'FL'], tampa: ['Tampa', 'FL'],
  ottumwa: ['Ottumwa', 'IA'], pella: ['Pella', 'IA'], 'des-moines': ['Des Moines', 'IA'],
  oskaloosa: ['Oskaloosa', 'IA'], knoxville: ['Knoxville', 'IA'], minneapolis: ['Minneapolis', 'MN'],
} as const;
export type PilotTown = keyof typeof towns;
export const isPilotTown = (city?: string, state?: string): city is PilotTown =>
  city != null && Object.hasOwn(towns, city) && towns[city as PilotTown][1] === state;

export default function DaytonaMarket({ town, deals }: { town: PilotTown; deals: SpotlightCard[] }) {
  const [name, state] = towns[town];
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
