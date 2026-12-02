import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import { matchesOfferArea } from '../../shared/marketplaceOffers';
import { getLocalActivity } from '../utils/localActivity';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';
import BusinessActivityCards from './BusinessActivityCards';
import ActivityShareButton from './ActivityShareButton';

type LocalOffer = {
  id: string;
  title: string;
  price: number;
  images: string[];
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

function OfferCards({ offers, share = false }: { offers: LocalOffer[]; share?: boolean }) {
  return <div className="hm-spotlight-grid">
    {offers.map(offer => {
      const image = resolveProductImageFromList(offer.images);
      const path = '/product/' + encodeURIComponent(offer.id);
      const content = <Link key={offer.id} to={path} className="hm-spotlight-product">
        {image && <div className="hm-spotlight-image"><img src={image} alt="" loading="lazy" /></div>}
        <span className="hm-spotlight-title">{offer.title}</span>
        <strong>{formatMoneyDisplay(offer.price)}</strong>
      </Link>;
      if (!share) return content;
      return <article key={offer.id} className="flex flex-col gap-2">
        {content}
        <ActivityShareButton path={path} title={offer.title} />
      </article>;
    })}
  </div>;
}

export default function HomeLocalOffers({ location, stores, coordinates, fulfillment }: {
  location: DirectoryLocation | null;
  stores: PublicStore[];
  coordinates: ZipCoordinates | null;
  fulfillment: ReturnType<typeof useLocalFulfillment>;
}) {
  const business = useBusinessActivity('deals', location?.state);
  const marketplace = useMarketplaceOffers('direct-deals');
  const now = Date.now();
  const deals = location ? getLocalActivity(business.rows, location, coordinates, 4) : business.rows.slice(0, 4);
  const restaurantDeals = fulfillment.specials.filter(offer =>
    (!offer.starts_at || Date.parse(offer.starts_at) <= now) && (!offer.ends_at || Date.parse(offer.ends_at) > now));
  const marketplaceDeals = (marketplace.offers || []).filter(offer =>
    !location || matchesOfferArea(offer.fulfillment, location, 'state'));
  const products = Array.from(new Map([...restaurantDeals, ...marketplaceDeals].map(offer => [offer.id, offer])).values());
  const loading = business.loading || fulfillment.loading || (!marketplace.offers && !marketplace.error);
  const failed = business.failed || fulfillment.failed || Boolean(marketplace.error);
  const params = location ? new URLSearchParams(location).toString() : '';

  return <section className="hm-shop" aria-labelledby="home-deals-heading">
    <div className="hm-section-heading">
      <h2 id="home-deals-heading">Today’s Deals</h2>
      <Link className="hm-all-link" to={params ? '/deals?' + params : '/deals'}>See more deals</Link>
    </div>
    {deals.length > 0 && <BusinessActivityCards rows={deals} stores={stores} />}
    {products.length > 0 && <OfferCards offers={products.slice(0, 4)} share />}
    {!deals.length && !products.length && !loading && (
      <p className="py-4 text-sm">{failed ? 'Some deals are temporarily unavailable.' : 'There are no active deals right now.'}</p>
    )}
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
