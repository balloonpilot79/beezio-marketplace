import { TownSpecials, useTownSpecials } from './TownSpecials';
import { LocalPromotions } from './BusinessPromotions';
import { useTownFeatured } from '../hooks/useTownFeatured';
import ActivityShareButton from './ActivityShareButton';
import B2BTownPlacements from './B2BTownPlacements';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { publishedDirectoryMarket } from '../../shared/directoryPilot';
import { useBusinessActivity, type Activity } from '../hooks/useBusinessActivity';
import { usePublicStores, type PublicStore } from '../hooks/usePublicStores';
import { directoryPriority, withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import HomeLocalOffers, { useHomeLocalOffers, useLocalFulfillment } from './HomeLocalOffers';
import { EventSections } from './BusinessEvents';
import EditorialLocalEvents from './EditorialLocalEvents';
import TownMapBusinesses from './TownMapBusinesses';
import '../styles/beezio-home.css';

export function TownHomeHighlights({ location, stores, offers, events, afterDeals, skipDeals = false }: {
  location: DirectoryLocation | null;
  stores: PublicStore[];
  offers: ReturnType<typeof useHomeLocalOffers>;
  events: Activity[];
  afterDeals?: ReactNode;
  skipDeals?: boolean;
}) {
  const dealCount = skipDeals ? 0 : offers.deals.length + offers.products.length;
  const upcomingCount = events.filter(event => event.event_type !== 'community').length;
  return <>
    {(dealCount > 0 || upcomingCount > 0) &&
      <div className={dealCount === 1 && upcomingCount === 1 ? 'hm-paired-highlights' : undefined}>
        {dealCount === 0 ? null : afterDeals
          ? <div><HomeLocalOffers location={location} stores={stores} offers={offers} />{afterDeals}</div>
          : <HomeLocalOffers location={location} stores={stores} offers={offers} />}
        <EventSections location={location} stores={stores} rows={events} only="upcoming-events" home />
      </div>}
    {dealCount === 0 && afterDeals}
    {events.length > upcomingCount &&
      <EventSections location={location} stores={stores} rows={events} only="community-events" home />}
    <EditorialLocalEvents location={location} businessEvents={events} home />
  </>;
}

export default function TownHomePreview({ location, afterDeals }: { location: DirectoryLocation; afterDeals?: ReactNode }) {
  const { stores, loading: storesLoading, error: storesError, retry } = usePublicStores();
  const fulfillment = useLocalFulfillment(location.zip);
  const offers = useHomeLocalOffers(location, fulfillment, true);
  const specials = useTownSpecials(location);
  const featured = useTownFeatured(location, stores);
  const hasDeals = offers.deals.length + offers.products.length > 0;
  const showSpecials = Boolean(hasDeals || specials.active.length || specials.next);
  const eventResults = useBusinessActivity('events', location.state, undefined, true, location.city);
  const events = eventResults.rows.filter(row => directoryPriority(row, location, null).rank === 0);
  const localStores = stores.filter(store => directoryPriority(store.directory, location, null).rank === 0).slice(0, 4);
  const market = publishedDirectoryMarket(location, import.meta.env.VITE_DIRECTORY_PILOT_MARKETS);
  const directoryPath = withDirectoryLocation('/stores?scope=local', location);
  const eventPath = withDirectoryLocation('/events', location);
  const dealsPath = withDirectoryLocation('/deals', location);
  const remaining = 4 - localStores.length;

  return <section className="discovery-town-preview" aria-label={`Local highlights in ${location.city}`}>
    {showSpecials && <TownSpecials city={location.city} state={location.state} specials={specials} home
      native={hasDeals ? <HomeLocalOffers location={location} stores={stores} offers={offers} bare /> : undefined}
      more={<Link className="hm-all-link" to={dealsPath}>See more deals</Link>} />}
    <LocalPromotions featured={featured} />
    <TownHomeHighlights location={location} stores={stores} offers={offers} events={events} skipDeals={showSpecials} />
    <B2BTownPlacements location={location} />
    {afterDeals}
    {(offers.loading || eventResults.loading || storesLoading) &&
      <p className="my-3 text-sm" role="status">Loading local deals, events and businesses…</p>}
    {(offers.failed || eventResults.failed) &&
      <p className="my-3 text-sm" role="status">
        Some local updates couldn’t load. <Link className="bz-text-link" to={dealsPath}>Browse deals</Link>
        {' · '}<Link className="bz-text-link" to={eventPath}>Browse events</Link>
      </p>}
    <section className="hm-shop" aria-labelledby="town-home-businesses">
      <div className="hm-section-heading">
        <h2 id="town-home-businesses">Local businesses in {location.city}</h2>
        <Link className="hm-all-link" to={directoryPath}>Browse all businesses</Link>
      </div>
      {localStores.length > 0 && <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {localStores.map(store => <li key={store.listingId || store.slug} className="rounded-xl border bg-white p-3">
          <h3 className="font-semibold">{store.storePath
            ? <Link className="bz-text-link" to={withDirectoryLocation(store.storePath, location)}>{store.name}</Link>
            : store.name}</h3>
          <p className="text-sm text-slate-600">{store.directory?.category}</p>
          {store.storePath && <ActivityShareButton path={withDirectoryLocation(store.storePath, location)} title={store.name} />}
        </li>)}
      </ul>}
      {storesError && <button className="bz-text-link" type="button" onClick={retry}>Retry local business profiles</button>}
      {market && remaining > 0 && !storesLoading && <TownMapBusinesses key={market} preview previewLimit={remaining}
        market={market} stores={stores} city={location.city} state={location.state} />}
      {!market && !localStores.length && !storesLoading && !storesError &&
        <p className="text-sm text-slate-600">No business profiles are listed here yet.</p>}
    </section>
  </section>;
}
