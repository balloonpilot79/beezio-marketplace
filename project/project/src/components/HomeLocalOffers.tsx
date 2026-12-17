import MainStreetArt from './MainStreetArt';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import { townCardPhoto } from '../utils/townCardPhoto';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { chooseDailySpotlight } from '../utils/townDealSpotlight';
import type { PublicStore } from '../hooks/usePublicStores';
import { matchesOfferArea } from '../../shared/marketplaceOffers';
import { directoryPriority, withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import BusinessActivityCards from './BusinessActivityCards';
import ActivityShareButton from './ActivityShareButton';
import { sameSpecialTown, specialTime } from '../utils/townSpecials';

type LocalOffer = {
  id: string;
  title: string;
  price: number;
  images: string[];
  zip_codes?: string[];
  starts_at?: string;
  ends_at?: string;
};

const restaurantsEnabled = import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true';
const servicesEnabled = import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true';

export function useLocalFulfillment(zip?: string) {
  const [local, setLocal] = useState<{ zip: string; restaurants: LocalOffer[]; services: LocalOffer[]; failed: boolean }>();
  useEffect(() => {
    if (!zip || (!restaurantsEnabled && !servicesEnabled)) return;
    let active = true;
    Promise.allSettled([
      restaurantsEnabled ? supabase.rpc('browse_restaurant_specials', { p_zip: zip }) : null,
      servicesEnabled ? supabase.rpc('browse_local_services', { p_zip: zip }) : null,
    ]).then(([restaurants, services]) => {
      if (!active) return;
      setLocal({
        zip,
        restaurants: restaurants.status === 'fulfilled' && Array.isArray(restaurants.value?.data) ? restaurants.value.data : [],
        services: services.status === 'fulfilled' && Array.isArray(services.value?.data) ? services.value.data : [],
        failed: [restaurants, services].some(result => result.status === 'rejected' || Boolean(result.value?.error)),
      });
    });
    return () => { active = false; };
  }, [zip]);
  const current = local?.zip === zip ? local : undefined;
  return {
    specials: current?.restaurants || [],
    services: current?.services || [],
    loading: Boolean(zip && (restaurantsEnabled || servicesEnabled) && !current),
    failed: current?.failed ?? false,
  };
}

function OfferCards({ offers, location = null, share = false, horizontal = false, showEnd = false }: { offers: LocalOffer[]; location?: DirectoryLocation | null; share?: boolean; horizontal?: boolean; showEnd?: boolean }) {
  return <div className={share ? horizontal ? 'hm-activity-list grid gap-2' : 'hm-local-card-grid grid gap-2 sm:gap-4' : 'hm-spotlight-grid'}>
    {offers.map(offer => {
      const image = resolveProductImageFromList(offer.images);
      const path = withDirectoryLocation('/product/' + encodeURIComponent(offer.id), location);
      const fallback = <div className="main-street-card"><Link to={path}><MainStreetArt category={share ? 'Deals' : 'Shops'} /><span className="main-street-copy"><strong>{offer.title}</strong><small>{formatMoneyDisplay(offer.price)}</small></span></Link>
        {share && <div className="px-4 pb-3"><ActivityShareButton path={path} title={offer.title} compact /></div>}</div>;
      return <PhotoFirstTownEntry key={offer.id} photos={[image]} fallback={fallback}>{(photo, onError) => !share ? <Link to={path} className="hm-spotlight-product">
        <div className="hm-spotlight-image"><img src={photo} alt="" loading="lazy" onError={onError} /></div>
        <span className="hm-spotlight-title">{offer.title}</span>
        <strong>{formatMoneyDisplay(offer.price)}</strong>
      </Link> : <article className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border bg-white p-2 sm:block sm:p-3 ${horizontal ? "hm-activity-horizontal" : ""}`}>
        <Link to={path} className="hm-activity-link flex min-w-0 items-center gap-2 sm:block">
          <img src={photo} alt="" loading="lazy" onError={onError} className={horizontal ? "hm-activity-flyer" : "h-14 w-14 shrink-0 rounded object-cover sm:mb-2 sm:h-32 sm:w-full"} />
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-sm font-bold">{offer.title}</h3>
            <strong className="text-sm">{formatMoneyDisplay(offer.price)}</strong>
            {showEnd && offer.ends_at && Number.isFinite(Date.parse(offer.ends_at)) && <p className="text-xs text-slate-600">Ends <time dateTime={offer.ends_at}>{specialTime(Date.parse(offer.ends_at))}</time></p>}
            {showEnd && <p className="text-xs font-semibold underline">View offer</p>}
          </div>
        </Link>
        <div className="hm-activity-actions sm:mt-2"><ActivityShareButton path={path} title={offer.title} compact /></div>
      </article>}</PhotoFirstTownEntry>;
    })}
  </div>;
}

export function useHomeLocalOffers(location: DirectoryLocation | null, fulfillment: ReturnType<typeof useLocalFulfillment>, citySpecials = false) {
  const business = useBusinessActivity('deals', location?.state);
  const marketplace = useMarketplaceOffers('direct-deals');
  const now = Date.now();
  const matching = location ? business.rows.filter(row => citySpecials
    ? sameSpecialTown(row, location) && row.placement === 'daily_deal' && Date.parse(row.starts_at) <= now && Date.parse(row.ends_at) > now
    : directoryPriority(row, location, null).rank === 0) : [];
  const spotlight = chooseDailySpotlight(matching, location, now);
  const deals = (spotlight ? [spotlight, ...matching.filter(row => row.id !== spotlight.id)] : matching).slice(0, 4);
  const restaurantDeals = fulfillment.specials.filter(offer =>
    (!offer.starts_at || Date.parse(offer.starts_at) <= now) && (!offer.ends_at || Date.parse(offer.ends_at) > now));
  const marketplaceDeals = (marketplace.offers || []).filter(offer =>
    location && matchesOfferArea(offer.fulfillment, location, 'local') && !('region' in offer.fulfillment));
  const promotedProducts = new Set(deals.map(deal => deal.product_id));
  const products = citySpecials ? (marketplace.offers || []).filter(offer => {
    const { fulfillment } = offer;
    return !promotedProducts.has(offer.id) && !('region' in fulfillment) && fulfillment.kind !== 'service' &&
      sameSpecialTown({ city: fulfillment.city, state: fulfillment.state || '' }, location) &&
      Date.parse(fulfillment.startsAt || '') <= now && Date.parse(fulfillment.endsAt || '') > now;
  }).slice(0, 4).map(offer => ({ ...offer, ends_at: 'endsAt' in offer.fulfillment ? offer.fulfillment.endsAt : undefined })) : Array.from(new Map([...restaurantDeals, ...marketplaceDeals]
    .filter(offer => !promotedProducts.has(offer.id)).map(offer => [offer.id, offer])).values()).slice(0, 4);
  return {
    deals, products, spotlight,
    loading: business.loading || fulfillment.loading || (!marketplace.offers && !marketplace.error),
    failed: business.failed || fulfillment.failed || Boolean(marketplace.error),
  };
}

export default function HomeLocalOffers({ location, stores, offers, bare = false, photosOnly = false }: {
  location: DirectoryLocation | null;
  stores: PublicStore[];
  offers: ReturnType<typeof useHomeLocalOffers>;
  bare?: boolean;
  photosOnly?: boolean;
}) {
  const { deals, products, spotlight } = offers;
  const otherDeals = spotlight ? deals.filter(row => row.id !== spotlight.id) : deals;
  if (!deals.length && !products.length) return null;
  const horizontal = deals.length + products.length < 3;
  const cards = <>
    {spotlight && <div className={townCardPhoto(spotlight.image_url) ? 'hm-deal-spotlight mb-4 rounded-xl border border-amber-400 bg-amber-50 p-3' : 'mb-4'}>
      <h3 className="mb-2 font-semibold">Daily Deal Spotlight</h3>
      <BusinessActivityCards rows={[spotlight]} stores={stores} location={location} home horizontal showDealEnd={bare} photosOnly={photosOnly} />
    </div>}
    {otherDeals.length > 0 && <BusinessActivityCards rows={otherDeals} stores={stores} location={location} home horizontal={horizontal} showDealEnd={bare} photosOnly={photosOnly} />}
    {products.length > 0 && <OfferCards offers={products} location={location} share horizontal={horizontal} showEnd={bare} />}
  </>;
  return bare ? cards : <section className="hm-shop" aria-labelledby="home-deals-heading">
    <div className="hm-section-heading">
      <h2 id="home-deals-heading">Today’s Deals</h2>
      <Link className="hm-all-link" to={withDirectoryLocation('/deals', location)}>See more deals</Link>
    </div>
    {cards}
  </section>;
}

export function HomeLocalFulfillment({ zip, fulfillment }: {
  zip?: string;
  fulfillment: ReturnType<typeof useLocalFulfillment>;
}) {
  const upcoming = fulfillment.specials.filter(offer => offer.starts_at && Date.parse(offer.starts_at) > Date.now());
  const sections = [
    { title: 'Upcoming restaurant specials', href: '/restaurant-specials', offers: upcoming },
    { title: 'Local services', href: '/services', offers: fulfillment.services },
  ];
  return sections.filter(section => section.offers.length).map(section => (
    <section className="hm-shop" key={section.title}>
      <div className="hm-section-heading">
        <h2>{section.title}</h2>
        <Link className="hm-all-link" to={zip ? section.href + '?zip=' + zip : section.href}>See more</Link>
      </div>
      <OfferCards offers={section.offers.slice(0, 4)} />
    </section>
  ));
}
