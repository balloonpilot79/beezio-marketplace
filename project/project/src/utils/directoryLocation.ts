import { normalizeUsState } from './locationMatching';

export type DirectoryLocation = { city: string; state: string; zip: string };
type Coordinates = readonly [number, number];
export type ZipCoordinates = Map<string, Coordinates>;

export function readDirectoryLocation(params: URLSearchParams, profile?: {
  city?: string; state?: string; country?: string; zip_code?: string; location?: string;
} | null): DirectoryLocation | null {
  const explicit = params.has('city') || params.has('state') || params.has('zip');
  const locationParts = (profile?.location || '').split(',');
  const country = (profile?.country || '').trim().toUpperCase();
  if (!explicit && country && !['US', 'USA', 'UNITED STATES', 'UNITED STATES OF AMERICA'].includes(country)) return null;
  const city = String(explicit ? params.get('city') || '' : profile?.city || (locationParts.length > 1 ? locationParts[0] : '')).trim().slice(0, 80);
  const state = normalizeUsState(explicit ? params.get('state') : profile?.state || locationParts[1]);
  const sameSavedCity = explicit && city && state === normalizeUsState(profile?.state || locationParts[1]) &&
    city.toLowerCase() === String(profile?.city || locationParts[0] || '').trim().toLowerCase() &&
    (!country || ['US', 'USA', 'UNITED STATES', 'UNITED STATES OF AMERICA'].includes(country));
  const rawZip = String((explicit ? params.get('zip') || (sameSavedCity ? profile?.zip_code : '') : profile?.zip_code) || '').trim();
  const zip = /^\d{5}(?:-\d{4})?$/.test(rawZip) ? rawZip.slice(0, 5) : '';
  return state ? { city, state, zip } : null;
}

export function withDirectoryLocation(path: string, location: DirectoryLocation | null) {
  if (!location) return path;
  const [pathname, query] = path.split('?');
  const params = new URLSearchParams(query);
  for (const key of ['city', 'state', 'zip'] as const) {
    const value = location[key];
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return params.size ? pathname + '?' + params : pathname;
}

export function directoryLocationPath(location: DirectoryLocation | null, explicitZip: string | null = null) {
  if (!location) return '/stores';
  const params = new URLSearchParams({ state: location.state });
  if (location.city) params.set('city', location.city);
  if (explicitZip && /^\d{5}$/.test(explicitZip)) params.set('zip', explicitZip);
  return `/stores?${params}`;
}

export function directoryDistanceMiles(a: Coordinates, b: Coordinates) {
  const rad = Math.PI / 180;
  const lat = Math.sin((b[0] - a[0]) * rad / 2);
  const lon = Math.sin((b[1] - a[1]) * rad / 2);
  const chord = lat * lat + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * lon * lon;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(chord)));
}

let zipCoordinates: Promise<ZipCoordinates> | undefined;
export function loadDirectoryCoordinates() {
  // Representative coordinates from the US Census 2024 ZCTA Gazetteer.
  zipCoordinates ??= fetch('/data/us-zcta-2024.csv').then(async response => {
    if (!response.ok) throw new Error('ZIP locations unavailable');
    const rows = (await response.text()).trim().split('\n');
    if (!/^\d{5},/.test(rows[0])) throw new Error('Invalid ZIP location data');
    return new Map(rows.map(row => {
      const [zip, lat, lon] = row.split(',');
      return [zip, [Number(lat), Number(lon)]] as const;
    }));
  }).catch(error => {
    zipCoordinates = undefined;
    throw error;
  });
  return zipCoordinates;
}

export function directoryPriority(
  listing: { city: string; state: string; zip?: string; serviceZips?: string } | undefined,
  location: DirectoryLocation | null,
  coordinates: ZipCoordinates | null,
) {
  if (!listing || !location) return { rank: 3, distance: Infinity };
  const sameState = normalizeUsState(listing.state) === location.state;
  const sameCity = location.city !== '' && listing.city.toLowerCase() === location.city.toLowerCase();
  if (listing.serviceZips) {
    if (location.zip && listing.serviceZips.split(',').includes(location.zip)) return { rank: 0, distance: 0 };
    return { rank: 3, distance: Infinity };
  }
  if (sameState && (sameCity || Boolean(location.zip && listing.zip === location.zip))) return { rank: 0, distance: 0 };
  const origin = coordinates?.get(location.zip);
  const destination = listing.zip ? coordinates?.get(listing.zip) : undefined;
  const distance = origin && destination ? directoryDistanceMiles(origin, destination) : Infinity;
  if (distance <= 50) return { rank: 1, distance };
  return { rank: sameState ? 2 : 3, distance };
}
