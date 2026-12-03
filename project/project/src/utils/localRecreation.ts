import type { PublicStore } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from './directoryLocation';

type RecreationPlace = {
  name: string;
  activity: string;
  address?: string;
  hours?: string;
  path: string;
  external?: boolean;
};

const recreationCategory = /\b(?:recreation|go[ -]?karts?|karting|golf|bowling|arcades?|parks?|trails?|museums?|skating|swimming|aquatics?|attractions?)\b/i;

// Official venue or tourism links let visitors check hours without relying on a copied schedule.
const townGuide: Record<string, RecreationPlace[]> = {
  'daytona beach,FL': [
    { name: 'Daytona Lagoon', activity: 'Go-karts · Mini golf · Arcade', address: '601 Earl St',
      path: 'https://daytonalagoon.com/hours-and-location/', external: true },
    { name: 'Congo River Golf', activity: 'Outdoor mini golf', address: '2100 S Atlantic Ave',
      path: 'https://www.congoriver.com/daytona-beach-plan-your-adventure.html', external: true },
    { name: 'Daytona Beach Golf Club', activity: 'Golf · Driving range', address: '600 Wilder Blvd',
      path: 'https://daytonabeachgc.com/', external: true },
  ],
  'ottumwa,IA': [
    { name: 'Cedar Creek Golf Course', activity: 'Golf · Driving range', address: '13120 Angle Rd',
      path: 'https://cedarcreekgolfcourse.com/', external: true },
    { name: 'Beach Ottumwa', activity: 'Swimming · Waterpark', address: '101 Church St',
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
      name, activity: directory.category, address: directory.publicAddress, hours: directory.hours,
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
