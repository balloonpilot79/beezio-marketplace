import type { PublicStore } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from './directoryLocation';

type RecreationPlace = {
  name: string;
  activity: string;
  address?: string;
  hours?: string;
  path: string;
  external?: boolean;
  website?: string;
  town?: string;
};

const recreationCategory = /\b(?:recreation|go[ -]?karts?|karting|golf|bowling|arcades?|parks?|trails?|museums?|skating|swimming|aquatics?|attractions?|waterparks?|theme parks?|zoos?|zip[ -]?lin\w*|parasail\w*|adventure|kayak\w*|nature (?:preserve|center))\b/i;

const adventureCategory = /\b(?:adventure|zip[ -]?lin\w*|parasail\w*|go[ -]?karts?|karting|kayak\w*|climbing|ropes course|hiking|biking|trails?)\b/i;
export type RecreationFilter = 'attractions' | 'adventure';
export function matchesRecreation(place: RecreationPlace, filter: RecreationFilter | null) {
  if (!filter) return true;
  const description = place.name + ' ' + place.activity;
  if (filter === 'adventure') return adventureCategory.test(description);
  return !adventureCategory.test(description) || /\b(?:attractions?|golf|theme park|waterpark|wildlife park|arcade|recreation)\b/i.test(description);
}

// Official venue or tourism links let visitors check hours without relying on a copied schedule.
const townGuide: Record<string, RecreationPlace[]> = {
  'daytona beach,FL': [
    { name: 'Daytona Lagoon', activity: 'Go-karts · Mini golf · Arcade', address: '601 Earl St',
      path: 'https://daytonalagoon.com/hours-and-location/', external: true },
    { name: 'Congo River Golf', activity: 'Outdoor mini golf', address: '2100 S Atlantic Ave',
      hours: 'Sun–Thu 10 AM–11 PM · Fri–Sat 10 AM–midnight',
      path: 'https://www.congoriver.com/daytona-beach-plan-your-adventure.html', external: true },
    { name: 'Daytona Beach Golf Club', activity: 'Golf · Driving range', address: '600 Wilder Blvd',
      path: 'https://daytonabeachgc.com/', external: true },
  ],
  'orlando,FL': [
    { name: 'Gatorland', activity: 'Wildlife park · Ziplining', address: '14501 S Orange Blossom Trail',
      hours: 'Park hours daily 10 AM–5 PM. Zipline reservations required.',
      path: 'https://www.gatorland.com/', website: 'https://www.gatorland.com/experiences/screamin-gator-zip-line/', external: true },
  ],
  'ponce inlet,FL': [
    { name: 'Daytona Beach Parasail', activity: 'Parasailing', address: '4936 S Peninsula Dr',
      path: 'https://www.daytonaparasail.com/contact-us', external: true },
  ],
  'ottumwa,IA': [
    { name: 'Cedar Creek Golf Course', activity: 'Golf · Driving range', address: '13120 Angle Rd',
      path: 'https://cedarcreekgolfcourse.com/', external: true },
    { name: 'Beach Ottumwa', activity: 'Swimming · Waterpark', address: '101 Church St',
      hours: 'Outdoor waterpark season runs from Memorial Day to Labor Day.',
      path: 'https://www.meetottumwa.org/explore/beach_ottumwa/', external: true },
    { name: 'Wapello County Trails', activity: 'Walking · Biking', address: 'Ottumwa trail system',
      path: 'https://www.meetottumwa.org/explore/wapello_county_trails/', external: true },
  ],
};

const placeKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

export function getLocalRecreation(location: DirectoryLocation | null, stores: PublicStore[]): RecreationPlace[] {
  if (!location?.city) return [];
  const city = location.city.toLowerCase();
  const local = stores.flatMap(({ directory, name, storePath }) => {
    if (!directory || !storePath || directory.city.toLowerCase() !== city || directory.state !== location.state ||
      !recreationCategory.test(directory.category)) return [];
    return [{
      name, activity: directory.category, address: directory.publicAddress, hours: directory.hours, website: directory.website,
      path: withDirectoryLocation(storePath, location),
    }];
  });
  const places = new Map<string, RecreationPlace>(local.map(place => [placeKey(place.name), place]));
  for (const place of townGuide[city + ',' + location.state] || []) {
    const key = placeKey(place.name);
    if (!places.has(key)) places.set(key, place);
  }
  return [...places.values()];
}

export function getNearbyRecreation(location: DirectoryLocation | null, stores: PublicStore[]) {
  if (location?.state !== 'FL' || location.city.toLowerCase() !== 'daytona beach') return [];
  return getLocalRecreation({ city: 'Ponce Inlet', state: 'FL', zip: '32127' }, stores)
    .map(place => ({ ...place, town: 'Ponce Inlet, FL' }));
}
