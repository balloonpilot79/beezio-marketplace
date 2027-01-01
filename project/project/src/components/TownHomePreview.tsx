import { CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useState, type ReactNode } from 'react';
import { TownSpecials, useTownDiscoverySpecials } from './TownSpecials';
import { LocalPromotions } from './BusinessPromotions';
import TownEditorialSpotlight, { useTownEditorialSpotlight } from './TownEditorialSpotlight';
import { useTownFeatured } from '../hooks/useTownFeatured';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import HomeLocalOffers, { useHomeLocalOffers, useLocalFulfillment } from './HomeLocalOffers';
import BusinessActivityCards from './BusinessActivityCards';
import { EditorialEventCard, selectEditorialEvents } from './EditorialLocalEvents';
import { publicActivityPhoto } from '../utils/localActivity';
import { sameSpecialTown } from '../utils/townSpecials';
import { isUpcomingBusinessEvent } from '../utils/upcomingBusinessEvents';
import { currentReviewedTown } from './daytonaMarket.js';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import { townEditorialBusinessPath } from '../utils/townEditorialBusinessLinks';
import ActivityShareButton from './ActivityShareButton';
import TownNearbyInventory from './TownNearbyInventory';
import TownNearbyEditorial from './TownNearbyEditorial';
import { useTownNearbyGeo } from '../hooks/useTownNearbyGeo';
import '../styles/beezio-home.css';

const cardStyle = "min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3";
const gridStyle = "grid gap-2 sm:grid-cols-2";
const titleKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function TownEventImage({ src, className }: { src?: string | null; className: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt="" loading="lazy" decoding="async" className={className} onError={() => setFailed(true)} />
    : <span className={`town-event-icon ${className}`} aria-hidden="true"><CalendarDays size={22} /></span>;
}

export default function TownHomePreview({ location, fallbackDeals }: {
  location: DirectoryLocation; fallbackDeals?: ReactNode;
}) {
  const { stores, loading: storesLoading, error: storesError } = usePublicStores();
  const nearbyEnabled = location.state === 'FL';
  const nearbyGeo = useTownNearbyGeo(nearbyEnabled);
  const fulfillment = useLocalFulfillment(location.zip);
  const offers = useHomeLocalOffers(location, fulfillment, true);
  const { specials, nearbyGroups, loading: specialsLoading } = useTownDiscoverySpecials(location);
  const featured = useTownFeatured(location, stores);
  const { rows, loading: eventsLoading } = useBusinessActivity('events', location.state, undefined, true, location.city);
  const [now, setNow] = useState(Date.now);
  const { spotlight: editorialCandidate, onPhotoError: hideEditorialPhoto } = useTownEditorialSpotlight(location, stores, now, storesLoading||storesError);
  const editorialSpotlight = editorialCandidate && !featured.some(card => card.store.businessOwnerId === editorialCandidate.store.businessOwnerId) ? editorialCandidate : null;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const reviewed = currentReviewedTown(location.city, location.state, now);
  const reviewedEvents = reviewed?.upcoming.slice(0, 2) || [];
  const reviewedTitles = new Set(reviewed?.upcoming.map(event => titleKey(event.title)));
  const events = rows.filter(row => sameSpecialTown(row, location) && isUpcomingBusinessEvent(row, now) && !reviewedTitles.has(titleKey(row.title)));
  const editorial = selectEditorialEvents(location, events, now).filter(row => !reviewedTitles.has(titleKey(row.title))
    && Date.parse(row.startsAt) >= now);
  const eventPreviews = [
    ...events.map(row => ({ kind: 'business' as const, date: row.starts_at, row })),
    ...editorial.map(row => ({ kind: 'editorial' as const, date: row.startsAt, row })),
  ].sort((a,b) => Date.parse(a.date)-Date.parse(b.date)).slice(0, 2 - reviewedEvents.length);
  const dealsPath = reviewed?.localDeals.length ? reviewed.path + '?feed=deals' : withDirectoryLocation('/deals', location);
  const eventPath = reviewed?.upcoming.length ? reviewed.path + '?feed=events' : withDirectoryLocation('/events', location);
  const directoryPath = reviewed ? reviewed.path + '?view=directory#businesses' : withDirectoryLocation('/stores?scope=local', location);
  const promoted = new Set(featured.slice(0, 2).map(item => titleKey(item.store.name)));
  if (editorialSpotlight) promoted.add(titleKey(editorialSpotlight.store.name));
  const localStores = townHomepageBusinesses(stores, location).filter((store): store is typeof store & { storePath: string } => !!store.storePath && !promoted.has(titleKey(store.name))).slice(0, 2);
  const names = new Set([...promoted, ...localStores.map(store => titleKey(store.name))]);
  const localBusinesses = reviewed?.townBusinesses.filter(place => !names.has(titleKey(place.name))).slice(0, 2 - localStores.length).map(place=>({
    ...place, sharePath:townEditorialBusinessPath(reviewed.key+'-'+location.state.toLowerCase(),place.id),
  })) || [];
  const native = offers.deals.length ? { ...offers, deals: offers.deals.slice(0,1), products: [] } :
    { ...offers, products: offers.products.slice(0,1) };
  const hasNative = native.deals.length + native.products.length > 0;
  return <div className="discovery-town-preview" aria-label={`Local highlights in ${location.city}`}>
    {reviewed && reviewed.localDeals.length > 0 && <section className="hm-shop" aria-labelledby="reviewed-local-deals">
      <div className="hm-section-heading">
        <h2 id="reviewed-local-deals">Daily Deals</h2>
        <Link className="hm-all-link" to={dealsPath}>See more deals</Link>
      </div>
      <div className={gridStyle}>
        {reviewed.localDeals.slice(0, 2).map(deal => <article key={deal.id} className={cardStyle}>
          <p className="text-sm font-semibold text-slate-700">{deal.merchant}</p>
          <h3 className="font-bold">{deal.offer}{deal.art.startsWith('$') && !deal.offer.includes(deal.art) ? ' · ' + deal.art : ''}</h3>
          <p className="text-sm text-slate-700">{deal.sub}</p>
          <div className="flex flex-wrap items-center gap-3">
            <a className="bz-text-link inline-flex min-h-11 items-center" href={deal.url} target="_blank" rel="noopener noreferrer">See official offer</a>
            <ActivityShareButton compact path={reviewed.path + '?offer=' + encodeURIComponent(deal.id)} title={deal.offer} />
          </div>
        </article>)}
      </div>
      {(hasNative || fallbackDeals) && <details className="mt-2"><summary className="min-h-11 cursor-pointer py-3 font-semibold">Deals posted on Beezio</summary>
        {hasNative ? <HomeLocalOffers location={location} stores={stores} offers={native} bare /> : fallbackDeals}
      </details>}
    </section>}
    {!reviewed?.localDeals.length && <TownSpecials city={location.city} state={location.state} specials={specials} home
      native={hasNative ? <HomeLocalOffers location={location} stores={stores} offers={native} bare /> : fallbackDeals}
      more={<Link className="hm-all-link" to={dealsPath}>See more deals</Link>} />}
    {nearbyEnabled && !reviewed?.localDeals.length && !specials.active.length && !specials.next && !specialsLoading && !hasNative && !fallbackDeals && !offers.loading && <TownNearbyEditorial location={location} geo={nearbyGeo} now={now} kind="localDeals" nearbyGroups={nearbyGroups} />}
    {editorialSpotlight && <TownEditorialSpotlight spotlight={editorialSpotlight} location={location} onPhotoError={hideEditorialPhoto} />}
    <LocalPromotions featured={featured.slice(0, 2)} />
    {localStores.length + localBusinesses.length > 0 && <section className="hm-shop" aria-labelledby="town-local-businesses">
      <div className="hm-section-heading">
        <h2 id="town-local-businesses">Local businesses</h2>
        <Link className="hm-all-link" to={directoryPath}>Browse businesses</Link>
      </div>
      <div className={gridStyle}>
        {localStores.map(store => <article key={store.slug} className={cardStyle}>
          {(store.cover || store.image) && <img src={store.cover || store.image || undefined} alt="" loading="lazy"
            className="mb-2 aspect-video w-full rounded-lg object-cover" />}
          <h3 className="font-bold">{store.name}</h3>
          <p className="text-sm text-slate-700">{store.directory?.category || location.city}</p>
          <Link className="bz-text-link inline-flex min-h-11 items-center" to={withDirectoryLocation(store.storePath, location)}>View storefront</Link>
          <ActivityShareButton path={store.storePath} title={store.name} compact />
        </article>)}
        {localBusinesses.map(place => <article key={place.id} className={cardStyle}>
          {place.pic && <img src={'/daytona-market/' + place.pic + '.webp'} alt="" loading="lazy"
            className="mb-2 aspect-video w-full rounded-lg object-cover" />}
          <h3 className="font-bold">{place.name}</h3>
          <p className="text-sm text-slate-700">{place.desc}</p>
          <a className="bz-text-link inline-flex min-h-11 items-center" href={place.url} target="_blank" rel="noopener noreferrer">Visit business</a>
          {place.sharePath && <ActivityShareButton path={place.sharePath} title={place.name} compact />}
        </article>)}
      </div>
    </section>}
    {eventPreviews.length + reviewedEvents.length > 0 && <section className="hm-shop hm-events-section town-event-preview" aria-labelledby="town-upcoming">
      <div className="hm-section-heading">
        <h2 id="town-upcoming">Upcoming Events</h2>
        <Link className="hm-all-link" to={eventPath}>See more events</Link>
      </div>
      <div className="town-editorial-events">
        {reviewed && reviewedEvents.map(row => <article key={row.id} className={cardStyle}>
          <h3 className="font-bold">{row.title}</h3>
          <p className="text-sm text-slate-700">{row.place} · {row.when}</p>
          <div className="flex flex-wrap items-center gap-3">
            <a className="bz-text-link inline-flex min-h-11 items-center" href={row.url} target="_blank" rel="noopener noreferrer">Event details</a>
            <ActivityShareButton compact path={reviewed.path + '?event=' + encodeURIComponent(row.id)} title={row.title} event={{id:row.id,city:location.city,state:location.state,details:row.place+" · "+row.when}} />
          </div>
        </article>)}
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
    {nearbyEnabled && !eventsLoading && !eventPreviews.length && !reviewedEvents.length && <TownNearbyEditorial location={location} geo={nearbyGeo} now={now} kind="upcoming" />}
  </div>;
}
