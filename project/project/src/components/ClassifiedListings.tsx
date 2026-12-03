import { useEffect, useState } from 'react';
import { listingPath, listingRoot, type Listing, type ListingKind } from '../../shared/classifiedListings';
import { ClassifiedRail } from './ClassifiedListingCards';
import { useClassifiedQuery } from '../hooks/useClassifiedQuery';
import { withDirectoryLocation, type DirectoryLocation, type ZipCoordinates } from '../utils/directoryLocation';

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

export function useLocalClassifiedListings(kind: ListingKind, location: DirectoryLocation | null) {
  return useClassifiedQuery('classified_search', location?.city ? {
    listing_kind: kind, city_filter: location.city, state_filter: location.state, page_size: 8,
  } : null, 60000);
}

export function HomeClassifiedRail({ kind, title, listings, location }: {
  kind: ListingKind; title: string; listings: Listing[]; location: DirectoryLocation | null;
}) {
  return <ClassifiedRail home kind={kind} title={title} listings={listings}
    href={withDirectoryLocation(listingRoot(kind), location)}
    cardOptions={item => ({ href: withDirectoryLocation(listingPath(kind, item.id), location) })} />;
}

export function StoreClassifiedListings({ ownerId }: { ownerId: string }) {
  const { listings } = useClassifiedQuery('classified_store_inventory', ownerId ? { business_owner: ownerId } : null, 60000);
  return <>
    <ClassifiedRail kind="property" title="Real Estate Listings" owner={ownerId} listings={listings.filter(row => row.kind === 'property')} />
    <ClassifiedRail kind="vehicle" title="Vehicle Inventory" owner={ownerId} listings={listings.filter(row => row.kind === 'vehicle')} />
  </>;
}
