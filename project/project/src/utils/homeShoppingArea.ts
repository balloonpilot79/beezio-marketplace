import { directoryDistanceMiles, loadDirectoryCoordinates, readDirectoryLocation, type DirectoryLocation } from './directoryLocation';
import { normalizeUsState } from './locationMatching';
import { publicReviewRead } from './publicReviewRead';
import { townDirectoryIdentity } from './townPowerhouseSpotlight';

export function loadApproximateShoppingArea(signal: AbortSignal) {
  return fetch('/.netlify/functions/shopping-area', publicReviewRead({ signal })).then(async response => {
    if (!response.ok || signal.aborted) return null;
    const raw = await response.json();
    const area = raw ? readDirectoryLocation(new URLSearchParams(raw)) : null;
    if (!area?.city || signal.aborted) return null;
    // Server hints can be imprecise; confirm it is a real US postal city
    // from the bundled static index before auto-selecting. Never persist it.
    const exact = (await loadCityIndex()).get(cityKey(area.city))?.find(choice => choice.state === area.state);
    if (!exact || signal.aborted) return null;
    return confirmedPublishedArea({...exact,zip:''},signal);
  }).catch(() => null);
}

// A postal city does not prove it has a published local edition. Share the
// existing bounded directory manifest read between coarse and device hints.
async function confirmedPublishedArea(exact:DirectoryLocation,signal:AbortSignal) {
  if(signal.aborted||!import.meta.env.VITE_SUPABASE_URL)return null;
  const slug=exact.city.toLowerCase().normalize('NFKD').replace(/[\p{M}'’]/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const town=townDirectoryIdentity(exact.state,slug);
  if(!town)return null;
  const {readTownDirectorySnapshot}=await import('./openStreetMapDirectory');
  const snapshot=await readTownDirectorySnapshot(import.meta.env.VITE_SUPABASE_URL,town.market,signal);
  return !signal.aborted&&snapshot?.market.state===exact.state&&cityKey(snapshot.market.name||'')===cityKey(exact.city)&&snapshot.pages.length>0?exact:null;
}

async function resolvePostalShoppingArea(input: string) {
  const zip = input.slice(0, 5);
  const response = await fetch('https://api.zippopotam.us/us/' + zip, { signal: AbortSignal.timeout(6000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('ZIP lookup unavailable');
  const place = (await response.json()).places?.[0];
  if (!place?.['place name'] || !place?.['state abbreviation']) return null;
  return readDirectoryLocation(new URLSearchParams({
    city: place['place name'], state: place['state abbreviation'], zip,
  }));
}

function cityKey(city: string) {
  return city.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[.'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

type CityIndex = Map<string, DirectoryLocation[]>;
let cityIndex: Promise<CityIndex> | undefined;
let postalIndex = new Map<string,Map<string,DirectoryLocation>>();

function loadCityIndex() {
  cityIndex ??= fetch('/data/us-postal-cities.tsv', { signal: AbortSignal.timeout(6000) })
    .then(async response => {
      if (!response.ok) throw new Error('City lookup unavailable');
      const cities = new Map<string, Map<string, DirectoryLocation>>();
      for (const row of (await response.text()).split(/\r?\n/)) {
        const [city, rawState, zip = ''] = row.split('\t');
        const state = normalizeUsState(rawState);
        const key = cityKey(city);
        if (!key || !state || (zip && !/^\d{5}$/.test(zip))) continue;
        if(zip){const matches=postalIndex.get(zip)||new Map<string,DirectoryLocation>();
          matches.set(state+':'+key,{city,state,zip});postalIndex.set(zip,matches);}
        const sameName = cities.get(key) || new Map<string, DirectoryLocation>();
        const existing = sameName.get(state);
        sameName.set(state, { city: existing?.city || city, state, zip: !existing || existing.zip === zip ? zip : '' });
        cities.set(key, sameName);
      }
      if (!cities.size) throw new Error('City lookup unavailable');
      return new Map(Array.from(cities, ([key, matches]) => [key,
        [...matches.values()].sort((a, b) => a.state.localeCompare(b.state))]));
    }).catch(error => { cityIndex = undefined; postalIndex=new Map(); throw error; });
  return cityIndex;
}

function shoppingCityAlias(city: string, state?: string): DirectoryLocation | null {
  if (cityKey(city) === 'granville county' && (!state || state === 'NC')) return {city:'Granville County',state:'NC',zip:''};
  if (cityKey(city) === 'daytona' && (!state || state === 'FL')) {
    return { city: 'Daytona Beach', state: 'FL', zip: '' };
  }
  return null;
}

function explicitLocation(city: string, stateName: string) {
  const state = normalizeUsState(stateName);
  return /\p{L}/u.test(city) && city.length <= 80 && state ? shoppingCityAlias(city, state) ?? { city, state, zip: '' } : null;
}

async function withKnownCity(area: DirectoryLocation) {
  try {
    const match = (await loadCityIndex()).get(cityKey(area.city))?.find(choice => choice.state === area.state);
    return match ?? area;
  } catch {
    // Explicit city + state remains usable even if the static index cannot load.
    return area;
  }
}

export async function findShoppingAreas(value: string): Promise<DirectoryLocation[]> {
  const input = value.trim().replace(/\s+/g, ' ');
  if (!input || input.length > 110) return [];
  if (/^\d{5}(?:-\d{4})?$/.test(input)) {
    const result = await resolvePostalShoppingArea(input);
    return result ? [result] : [];
  }
  if (input.includes(',')) {
    const [city, state, extra] = input.split(',').map(part => part.trim());
    const explicit = extra === undefined ? explicitLocation(city, state) : null;
    return explicit ? [await withKnownCity(explicit)] : [];
  }
  if (!/\p{L}/u.test(input)) return [];
  const words = input.split(' ');
  let qualified: DirectoryLocation | null = null;
  for (let count = Math.min(3, words.length - 1); count >= 1 && !qualified; count--) {
    qualified = explicitLocation(words.slice(0, -count).join(' '), words.slice(-count).join(' '));
  }
  const target = qualified ?? shoppingCityAlias(input);
  try {
    const cities = await loadCityIndex();
    // Check the full city first so names like New York are not split.
    const exact = cities.get(cityKey(input));
    if (exact?.length) return exact;
    return target ? [cities.get(cityKey(target.city))?.find(choice => choice.state === target.state) ?? target] : [];
  } catch (error) {
    if (target) return [target];
    throw error;
  }
}

export async function resolveShoppingArea(value: string) {
  const matches = await findShoppingAreas(value);
  return matches.length === 1 ? matches[0] : null;
}

export async function getDeviceShoppingArea() {
  if (!navigator.geolocation) return null;
  const { coords } = await new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 60000, timeout: 8000 }));
  const [coordinates]=await Promise.all([loadDirectoryCoordinates(),loadCityIndex()]);
  let nearestZip = '';
  // These are approximate ZIP centroids, not exact boundaries. Do not assign
  // a town from a distant center; let the visitor choose manually instead.
  let nearestDistance = 15;
  for (const [zip, point] of coordinates) {
    const distance = directoryDistanceMiles([coords.latitude, coords.longitude], point);
    if (distance < nearestDistance) {
      nearestZip = zip;
      nearestDistance = distance;
    }
  }
  if(!nearestZip)return null;
  // Use bundled postal and ZCTA data only. No device coordinates or derived
  // ZIP are sent to a geolocation/ZIP vendor. Ambiguous ZIPs are not guessed.
  const matches=[...(postalIndex.get(nearestZip)?.values()||[])];
  if(matches.length!==1)return null;
  return confirmedPublishedArea(matches[0],AbortSignal.timeout(3500));
}
