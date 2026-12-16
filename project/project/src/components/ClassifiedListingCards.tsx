import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import ActivityShareButton from './ActivityShareButton';
import { categoryLabel, listingPath, listingPrice, listingRoot, type Listing, type ListingKind } from '../../shared/classifiedListings';

type CardListing = Pick<Listing, 'id' | 'kind' | 'category' | 'title' | 'details' | 'featured_paid' | 'featured_until' |
  'price_cents' | 'photos' | 'city' | 'state' | 'business_name' | 'availability'>;
type CardOptions = { href?: string; image?: ReactNode };

export function ClassifiedCard({ item, href, image }: { item: CardListing } & CardOptions) {
  const details = item.details;
  const essentials = item.kind === 'vehicle'
    ? [details.year, details.mileage && Number(details.mileage).toLocaleString('en-US') + ' mi']
    : [details.acreage && details.acreage + ' acres', details.bedrooms && details.bedrooms + ' beds', details.sqft && details.sqft + ' sq ft'];
  const sponsored = item.featured_paid && item.featured_until && Date.parse(item.featured_until) > Date.now();
  const path = href ?? listingPath(item.kind, item.id);
  return <PhotoFirstTownEntry photos={item.photos || []} fallback={
    <div className="border-b border-slate-200 py-2"><Link className="bz-text-link" to={path}>{item.title} ↗</Link>
      <small className="block text-slate-600">{listingPrice(item.price_cents)} · {[item.city,item.state].filter(Boolean).join(', ')}</small><ActivityShareButton path={path} title={item.title} compact />
    </div>
  }>{(photo, onError) => <article className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900">
    <Link className="block hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600"
      to={path}>
      {image ?? <img className="aspect-[16/10] w-full bg-slate-100 object-cover" src={photo} alt="" loading="lazy" decoding="async" onError={onError} />}
      <div className="space-y-0.5 p-2.5 sm:p-3">
        {sponsored && <p className="text-xs font-semibold text-amber-900">Sponsored</p>}
        <p className="text-sm font-bold sm:text-base">{listingPrice(item.price_cents)}</p>
        <h3 className="line-clamp-2 break-words text-sm font-semibold">{item.title}</h3>
        <p className="truncate text-xs text-slate-600">{[item.city, item.state].filter(Boolean).join(', ')}</p>
        <p className="truncate text-xs text-slate-700">{[categoryLabel(item.kind, item.category), ...essentials].filter(Boolean).join(' · ')}</p>
        <p className="truncate text-xs text-slate-600">{item.business_name}</p>
        {item.availability === 'pending' && <p className="text-xs font-semibold text-amber-900">Pending</p>}
      </div>
    </Link>
    <div className="px-2.5 pb-2.5 sm:px-3 sm:pb-3"><ActivityShareButton path={path} title={item.title} /></div>
  </article>}</PhotoFirstTownEntry>;
}

export function ClassifiedRail({ listings, title, kind, owner, home = false, href, cardOptions }: {
  listings: CardListing[]; title: string; kind: ListingKind; owner?: string; home?: boolean; href?: string;
  cardOptions?: (item: CardListing) => CardOptions;
}) {
  const heading = useId();
  if (!listings.length) return null;
  const destination = href ?? (listingRoot(kind) + (owner ? '?business=' + encodeURIComponent(owner) : ''));
  return <section className={home ? 'hm-shop mb-8' : 'my-8 space-y-3'} aria-labelledby={heading}>
    <div className={home ? 'hm-section-heading' : 'flex items-center justify-between gap-3'}>
      <h2 id={heading} className="text-xl font-bold">{title}</h2>
      <Link className={home ? 'hm-all-link' : 'text-sm font-semibold underline'} to={destination} aria-label={`View all ${title.toLowerCase()}`}>View All</Link>
    </div>
    <div className="grid auto-cols-[calc((100%-0.625rem)/2)] grid-flow-col gap-2.5 overflow-x-auto overscroll-x-contain pb-2 snap-x sm:auto-cols-[calc((100%-1.875rem)/4)] lg:auto-cols-[calc((100%-2.5rem)/5)]">
      {listings.map(item => <div key={item.id} className="min-w-0 snap-start"><ClassifiedCard item={item} {...cardOptions?.(item)} /></div>)}
    </div>
  </section>;
}
