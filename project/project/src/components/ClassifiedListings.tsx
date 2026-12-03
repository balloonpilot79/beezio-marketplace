import { useEffect, useState } from 'react';
import type { Listing } from '../../shared/classifiedListings';
import { ClassifiedRail } from './ClassifiedListingCards';
import { useClassifiedQuery } from '../hooks/useClassifiedQuery';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';

export { ClassifiedCard } from './ClassifiedListingCards';

type Area = { county: string; lat: number; lon: number };
export function useHomeClassifiedListings({ location, coordinates }: {
  location: DirectoryLocation | null; coordinates: ZipCoordinates | null;
}) {
  const [area, setArea] = useState<{ key: string; details: Area }>();
  const { city = '', state = '', zip = '' } = location || {};
  const [lat, lon] = coordinates?.get(zip) || [];
  const key = [city, state, zip, lat, lon].join('|');
  useEffect(() => {
    if (!state || (!city && !zip) || (zip && !coordinates)) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ city, state });
    if (lat !== undefined && lon !== undefined) {
      params.set('latitude', String(lat));
      params.set('longitude', String(lon));
    }
    void fetch('/.netlify/functions/classified-area?' + params, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then((details: Area | null) => { if (details && !controller.signal.aborted) setArea({ key, details }); })
      .catch(() => { /* City and ZIP matching are still available. */ });
    return () => controller.abort();
  }, [city, state, zip, lat, lon, coordinates, key]);
  const details = area?.key === key ? area.details : undefined;
  return useClassifiedQuery('classified_featured', city && state ? {
    area_city: city, area_state: state, area_zip: zip, area_county: details?.county || '',
    area_lat: lat ?? details?.lat ?? null, area_lon: lon ?? details?.lon ?? null,
  } : null, 60000);
}

export function HomeClassifiedListings({ listings }: { listings: Listing[] }) {
  return <>
    <ClassifiedRail home kind="property" title="Featured Real Estate" listings={listings.filter(row => row.kind === 'property')} />
    <ClassifiedRail home kind="vehicle" title="Featured Vehicles" listings={listings.filter(row => row.kind === 'vehicle')} />
  </>;
}

export function StoreClassifiedListings({ ownerId }: { ownerId: string }) {
  const { listings } = useClassifiedQuery('classified_store_inventory', ownerId ? { business_owner: ownerId } : null, 60000);
  return <>
    <ClassifiedRail kind="property" title="Real Estate Listings" owner={ownerId} listings={listings.filter(row => row.kind === 'property')} />
    <ClassifiedRail kind="vehicle" title="Vehicle Inventory" owner={ownerId} listings={listings.filter(row => row.kind === 'vehicle')} />
  </>;
}
