import { CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { TownSpecials, useTownSpecials } from './TownSpecials';
import { LocalPromotions } from './BusinessPromotions';
import { useTownFeatured } from '../hooks/useTownFeatured';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import HomeLocalOffers, { useHomeLocalOffers, useLocalFulfillment } from './HomeLocalOffers';
import BusinessActivityCards from './BusinessActivityCards';
import { EditorialEventCard, selectEditorialEvents } from './EditorialLocalEvents';
import { publicActivityPhoto } from '../utils/localActivity';
import { sameSpecialTown } from '../utils/townSpecials';
import '../styles/beezio-home.css';

function TownEventImage({ src, className }: { src?: string | null; className: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt="" loading="lazy" decoding="async" className={className} onError={() => setFailed(true)} />
    : <span className={`town-event-icon ${className}`} aria-hidden="true"><CalendarDays size={22} /></span>;
}

export default function TownHomePreview({ location, fallbackDeals }: {
  location: DirectoryLocation; fallbackDeals?: ReactNode;
}) {
  const { stores } = usePublicStores();
  const fulfillment = useLocalFulfillment(location.zip);
  const offers = useHomeLocalOffers(location, fulfillment, true);
  const specials = useTownSpecials(location);
  const featured = useTownFeatured(location, stores);
  const { rows } = useBusinessActivity('events', location.state, undefined, true, location.city);
  const events = rows.filter(row => sameSpecialTown(row, location) && Number.isFinite(Date.parse(row.starts_at)));
  const editorial = selectEditorialEvents(location, events);
  const eventPreviews = [
    ...events.map(row => ({ kind: 'business' as const, date: row.starts_at, row })),
    ...editorial.map(row => ({ kind: 'editorial' as const, date: row.startsAt, row })),
  ].sort((a,b) => Date.parse(a.date)-Date.parse(b.date)).slice(0,2);
  const dealsPath = withDirectoryLocation('/deals', location);
  const eventPath = withDirectoryLocation('/events', location);
  const native = offers.deals.length ? { ...offers, deals: offers.deals.slice(0,1), products: [] } :
    { ...offers, products: offers.products.slice(0,1) };
  const hasNative = native.deals.length + native.products.length > 0;
  return <div className="discovery-town-preview" aria-label={`Local highlights in ${location.city}`}>
    <TownSpecials city={location.city} state={location.state} specials={specials} home
      native={hasNative ? <HomeLocalOffers location={location} stores={stores} offers={native} bare /> : fallbackDeals}
      more={<Link className="hm-all-link" to={dealsPath}>See more deals</Link>} />
    <LocalPromotions featured={featured.slice(0, 2)} />
    {eventPreviews.length > 0 && <section className="hm-shop hm-events-section town-event-preview" aria-labelledby="town-upcoming">
      <div className="hm-section-heading">
        <h2 id="town-upcoming">Upcoming Events</h2>
        <Link className="hm-all-link" to={eventPath}>See more events</Link>
      </div>
      <div className="town-editorial-events">
        {eventPreviews.map(item => item.kind === 'business'
          ? <BusinessActivityCards key={`business:${item.row.id}`} rows={[item.row]} stores={stores} location={location} home horizontal events
              imageFor={(row, className) => {
                const store = stores.find(candidate => candidate.businessOwnerId === row.owner_user_id);
                const available = publicActivityPhoto(row.image_url) || store?.cover || store?.image;
                return <TownEventImage key={available || 'placeholder'} src={available} className={className} />;
              }} />
          : <EditorialEventCard key={`editorial:${item.row.id}`} row={item.row} location={location} />)}
      </div>
    </section>}
  </div>;
}
