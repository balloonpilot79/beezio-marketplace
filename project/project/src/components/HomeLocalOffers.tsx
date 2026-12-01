import { LocalPromotions } from './BusinessPromotions';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { catalogRotationSlot, rotateCatalog } from '../utils/catalogRotation';
import { formatRestaurantWindow } from '../../shared/restaurantWindow';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { matchesOfferArea } from '../../shared/marketplaceOffers';
import type { DirectoryLocation } from '../utils/directoryLocation';

type LocalOffer = { id: string; title: string; price: number; images: string[]; starts_at?: string; ends_at?: string };
const restaurantsEnabled = import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true';
const servicesEnabled = import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true';

export default function HomeLocalOffers({ location }: { location: DirectoryLocation | null }) {
  const zip = location?.zip;
  const [hasBusinessDeals,setHasBusinessDeals]=useState(false);
  const [local, setLocal] = useState<{ zip: string; restaurants: LocalOffer[]; services: LocalOffer[] }>();
  const [now] = useState(Date.now);
  const { offers } = useMarketplaceOffers('direct-deals');
  useEffect(() => {
    if (!zip) return;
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
      });
    });
    return () => { active = false; };
  }, [zip]);
  const matchingLocal = local && local.zip === zip ? local : null;
  const specials = matchingLocal?.restaurants || [];
  const upcoming = specials.filter(offer => (Date.parse(offer.starts_at || '') || 0) > now);
  const today = specials.filter(offer => (Date.parse(offer.starts_at || '') || 0) <= now);
  const deals = (offers || []).filter(offer =>
    ['shipping', 'digital', 'both'].includes(offer.fulfillment.kind) ||
    Boolean(location && matchesOfferArea(offer.fulfillment, location, 'local'))
  );
  const slot = catalogRotationSlot(now);
  const sections = [
    { title: 'Today’s deals', href: '/deals', offers: rotateCatalog([...today, ...deals], slot) },
    { title: 'Upcoming restaurant specials', href: `/restaurant-specials?zip=${zip || ''}`, offers: upcoming },
    { title: 'Featured local services', href: `/services?zip=${zip || ''}`, offers: rotateCatalog(matchingLocal?.services || [], slot) },
  ];
  return sections.filter(section => section.href === '/deals' || section.offers.length).map(section => (
    <section key={section.title} className="hm-shop">
      <div className="hm-section-heading">
        <h2>{section.title}</h2>
        <Link className="hm-all-link" to={section.href}>See more</Link>
      </div>
      {section.href==='/deals' && <LocalPromotions location={location} kindOnly="daily_deal" embedded onAvailability={setHasBusinessDeals}/>}
      {section.offers.length === 0 && !hasBusinessDeals && (
        <p className="py-4 text-sm">No active deals in your area right now. Check back for new offers from independent businesses.</p>
      )}
      <div className="hm-spotlight-grid">
        {section.offers.slice(0, 4).map((offer: LocalOffer) => {
          const image = resolveProductImageFromList(offer.images);
          return (
            <Link key={offer.id} to={'/product/' + offer.id} className="hm-spotlight-product">
              {image && <div className="hm-spotlight-image"><img src={image} alt="" loading="lazy" /></div>}
              <span className="hm-spotlight-title">{offer.title}</span>
              <strong>{formatMoneyDisplay(offer.price)}</strong>
              {offer.starts_at && offer.ends_at && <span>{formatRestaurantWindow(offer.starts_at, offer.ends_at)}</span>}
            </Link>
          );
        })}
      </div>
    </section>
  ));
}
