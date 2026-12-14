import { currentReviewedTown } from '../components/daytonaMarket.js';
import { pilotTowns } from './pilotTowns';
import { marketplaceProximity, type MarketplaceGeo } from './marketplaceNearby';
import type { DirectoryLocation } from './directoryLocation';

type Origin = { city: string; state: string; zip?: string };

export function rankTownRows<T>(rows: readonly T[], originFor: (row: T) => Origin | undefined, viewer: DirectoryLocation, geo: MarketplaceGeo | null) {
  return rows.map((row, index) => {
    const origin = originFor(row);
    const proximity = marketplaceProximity(origin, viewer, geo);
    const scope = proximity.band === 0 ? 0 : origin?.state === viewer.state ? 1 : origin?.state ? 2 : 3;
    return { row, origin, proximity, scope, index };
  }).sort((a, b) => a.scope - b.scope ||
    (a.proximity.distance === b.proximity.distance ? 0 : a.proximity.distance - b.proximity.distance) || a.index - b.index);
}

const corridor = new Set(['deltona', 'orange city', 'sanford', 'deland']);
export const isOrlandoDaytonaCorridor = (place: Origin) => place.state === 'FL' && corridor.has(place.city.toLowerCase());
const commuteTowns = ['Orlando', 'Daytona Beach'] as const;

export function nearbyEditorial(viewer: DirectoryLocation, geo: MarketplaceGeo | null, now: number, kind: 'localDeals' | 'upcoming') {
  const cities: ReadonlyArray<readonly [string, string]> = isOrlandoDaytonaCorridor(viewer)
    ? commuteTowns.map(city => [city, 'FL'] as const)
    : Object.values(pilotTowns);
  const ranked = rankTownRows(cities.map(([city, state]) => ({
    origin: { city, state }, content: currentReviewedTown(city, state, now),
  })), v => v.origin, viewer, geo);
  // These are in-person offers/events, not shippable nationwide listings.
  return ranked.filter(x => x.scope > 0 && x.proximity.distance <= 70 && x.row.content?.[kind].length).slice(0, 2);
}
