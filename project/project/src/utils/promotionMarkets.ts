import { directoryDistanceMiles, loadDirectoryCoordinates, type ZipCoordinates } from './directoryLocation';
import { normalizeUsState } from './locationMatching';
import { fetchIndexJson, includeExistingIowaTownPages, parseIndexStates, parseIndexTowns, siteIndexUrl, type IndexTown } from './siteIndex';

export type PromotionMarket = { key: string; city: string; state: string; zip: string; coordinates?: readonly [number, number] };
export const MAX_PROMOTION_TOWNS = 10;
export const MAX_PROMOTION_TOWN_DAYS = 100;
export const MAX_PROMOTION_RADIUS = 150;
const normalizeCity = (city: string) => city.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g,'');
const cityKey = (city: string, state: string) => state + ':' + normalizeCity(city);

export function indexPromotionMarkets(groups: Iterable<[string, IndexTown[]]>, postal: string, points: ZipCoordinates): PromotionMarket[] {
  const postals = new Map<string, string[]>();
  for (const row of postal.split(/\r?\n/)) {
    const [city, state, zip] = row.trimEnd().split('\t');
    if (!city || !normalizeUsState(state) || !/^\d{5}$/.test(zip ?? '')) continue;
    const key = cityKey(city, state);
    const list = postals.get(key) ?? [];
    list.push(zip);
    postals.set(key, list);
  }
  const markets = new Map<string, PromotionMarket>();
  for (const [state, towns] of groups) for (const town of towns) {
    const key = cityKey(town.name, state);
    const zips = postals.get(key) ?? [];
    const zip = zips.find(candidate => points.has(candidate)) ?? zips[0];
    if (zip) markets.set(key, { key, city: town.name, state, zip, coordinates: points.get(zip) });
  }
  return [...markets.values()].sort((a,b) => a.city.localeCompare(b.city) || a.state.localeCompare(b.state));
}

export async function loadPromotionMarkets(signal: AbortSignal): Promise<PromotionMarket[]> {
  const base = import.meta.env.VITE_SUPABASE_URL;
  const [rawIndex, postal, supplemental, coordinates] = await Promise.all([
    fetchIndexJson(siteIndexUrl(base), signal),
    fetch('/data/us-postal-cities.tsv', { signal }).then(response => {
      if (!response.ok) throw Error('Postal reference unavailable.');
      return response.text();
    }),
    fetch('/data/us-promotion-market-zips.tsv', { signal }).then(response => {
      if (!response.ok) throw Error('Town ZIP reference unavailable.');
      return response.text();
    }),
    loadDirectoryCoordinates().catch(() => new Map() as ZipCoordinates),
  ]);
  const states = parseIndexStates(rawIndex);
  const indexed: Array<[string, IndexTown[]]> = [];
  for (let i=0; i<states.length; i+=6) {
    const batch = await Promise.all(states.slice(i,i+6).map(async ({code}): Promise<[string,IndexTown[]]> =>
      [code,parseIndexTowns(await fetchIndexJson(siteIndexUrl(base,code),signal),code)]));
    indexed.push(...batch);
  }
  return indexPromotionMarkets(includeExistingIowaTownPages(states, new Map(indexed)).towns, postal+'\n'+supplemental, coordinates);
}

export function promotionMarketsInRadius(markets: PromotionMarket[], centerKey: string, miles: number) {
  const center = markets.find(town => town.key === centerKey)?.coordinates;
  if (!center || !Number.isFinite(miles) || miles < 1 || miles > MAX_PROMOTION_RADIUS) return [];
  return markets.flatMap(town => town.coordinates ? [{ town, distance: directoryDistanceMiles(center, town.coordinates) }] : [])
    .filter(match => match.distance <= miles).sort((a,b)=>a.distance-b.distance || a.town.key.localeCompare(b.town.key));
}

export function promotionWindows(markets: PromotionMarket[], startMs: number, days: number, daySpan: number) {
  if (!Number.isFinite(startMs) || !Number.isSafeInteger(days) || days < 1 || days > 30 || daySpan < 1 ||
      !markets.length || markets.length > MAX_PROMOTION_TOWNS || markets.length * days > MAX_PROMOTION_TOWN_DAYS ||
      new Set(markets.map(town => town.key)).size !== markets.length) throw Error('Choose up to 10 distinct towns and 100 town-days.');
  return markets.flatMap(({city,state,zip}) => Array.from({ length: days }, (_,i) => ({
    city,state,zip,starts_at: new Date(startMs+i*daySpan).toISOString(),ends_at: new Date(startMs+(i+1)*daySpan).toISOString(),
  })));
}
