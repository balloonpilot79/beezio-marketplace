import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  categoryLabel, listingPath, listingPrice, listingRoot, type Listing, type ListingKind,
} from '../../shared/classifiedListings';
import { useClassifiedQuery } from '../hooks/useClassifiedQuery';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';

export function ClassifiedCard({ item }: { item: Listing }) {
  const details = item.details;
  const essentials = item.kind === 'vehicle'
    ? [details.year, details.mileage && Number(details.mileage).toLocaleString('en-US') + ' mi']
    : [details.acreage && details.acreage + ' acres', details.bedrooms && details.bedrooms + ' beds', details.sqft && details.sqft + ' sq ft'];
  const sponsored = item.featured_paid && item.featured_until && Date.parse(item.featured_until) > Date.now();
  return <article className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900">
    <Link className="block h-full hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600"
      to={listingPath(item.kind, item.id)}>
      <img className="aspect-[16/10] w-full bg-slate-100 object-cover" src={item.photos[0]} alt="" loading="lazy" decoding="async" />
      <div className="space-y-0.5 p-2.5 sm:p-3">
        {sponsored && <p className="text-xs font-semibold text-amber-900">Sponsored</p>}
        <p className="text-sm font-bold sm:text-base">{listingPrice(item.price_cents)}</p>
        <h3 className="line-clamp-2 break-words text-sm font-semibold">{item.title}</h3>
        <p className="truncate text-xs text-slate-600">{item.city}, {item.state}</p>
        <p className="truncate text-xs text-slate-700">{[categoryLabel(item.kind, item.category), ...essentials].filter(Boolean).join(' · ')}</p>
        {item.kind === 'property' && <p className="truncate text-xs text-slate-600">{item.business_name}</p>}
        {item.availability === 'pending' && <p className="text-xs font-semibold text-amber-900">Pending</p>}
      </div>
    </Link>
  </article>;
}

export function ClassifiedRail({ listings, title, kind, owner, home = false }: {
  listings: Listing[]; title: string; kind: ListingKind; owner?: string; home?: boolean;
}) {
  if (!listings.length) return null;
  const heading = 'classified-' + kind;
  const destination = listingRoot(kind) + (owner ? '?business=' + encodeURIComponent(owner) : '');
  return <section className={home ? 'hm-shop mb-8' : 'my-8 space-y-3'} aria-labelledby={heading}>
    <div className={home ? 'hm-section-heading' : 'flex items-center justify-between gap-3'}>
      <h2 id={heading} className="text-xl font-bold">{title}</h2>
      <Link className={home ? 'hm-all-link' : 'text-sm font-semibold underline'} to={destination} aria-label={`View all ${title.toLowerCase()}`}>View All</Link>
    </div>
    <div className="grid auto-cols-[calc((100%-0.625rem)/2)] grid-flow-col gap-2.5 overflow-x-auto overscroll-x-contain pb-2 snap-x sm:auto-cols-[calc((100%-1.875rem)/4)] lg:auto-cols-[calc((100%-2.5rem)/5)]">
      {listings.map(item => <div key={item.id} className="min-w-0 snap-start"><ClassifiedCard item={item} /></div>)}
    </div>
  </section>;
}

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
