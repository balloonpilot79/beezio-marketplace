import { townDirectDeals } from '../../shared/townDirectDeals';
import { townReviewedEvents } from '../../shared/townReviewedEvents';
import { contentSlug } from '../../shared/townContentPaths';
import { DealCardVisual } from './LocalDealVisual';
import TownPublishLinks from './TownPublishLinks';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import TownHomeShelf from './TownHomeShelf';
import ShareAndEarn from './ShareAndEarn';
import TownTodaySpotlight, { type TownTodayListings } from './TownTodaySpotlight';
import ActivityShareButton from './ActivityShareButton';
import BusinessActivityCards from './BusinessActivityCards';
import { TownFeaturedShowcase } from './TownFeaturedShowcase';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import TownLocalBusinesses from './TownLocalBusinesses';
import TownVisitorGuide from './TownVisitorGuide';
import TownDirectStays from './TownDirectStays';
import { nationalCouponArt } from '../utils/reviewedDealPhoto';
import { currentNationalCoupons } from './daytonaMarket.js';
import { EditorialEventCard, selectEditorialEvents } from './EditorialLocalEvents';
import HomeLocalOffers, { useHomeLocalOffers, useLocalFulfillment } from './HomeLocalOffers';
import TownNearbyEditorial from './TownNearbyEditorial';
import TownNearbyInventory from './TownNearbyInventory';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';
import { SpecialCard, useTownDiscoverySpecials } from './TownSpecials';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores } from '../hooks/usePublicStores';
import { browseShoppingArea } from '../hooks/useShoppingArea';
import { useTownHomepageMedia } from '../hooks/useTownHomepageMedia';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import { useTownNearbyGeo } from '../hooks/useTownNearbyGeo';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { findShoppingAreas } from '../utils/homeShoppingArea';
import { sameSpecialTown } from '../utils/townSpecials';
import { isProductPlaceholder } from '../utils/imageHelpers';
import { publicActivityPhoto } from '../utils/localActivity';
import { isUpcomingBusinessEvent } from '../utils/upcomingBusinessEvents';
import '../styles/beezio-home.css';
import './unifiedStandardTownHome.css';
import './townShowcase.css';
import './orlandoEditorialHome.css';

export type UnifiedStandardTownHomeProps = {
  location: DirectoryLocation;
  directoryPath: string;
  fallbackDeals?: ReactNode;
  spotlightPhotos?: SpotlightCard[];
  spotlight?: TownTodayListings;
  marketplacePicks?: ReactNode;
  localDirectoryPreview?: ReactNode;
  children?: ReactNode;
};

function inheritReferral(path: string, search: string) {
  const ref = new URLSearchParams(search);
  const url = new URL(path, 'https://beezio.co');
  for (const key of ['ref', 'ambassador', 'recruit', 'influencer', 'ic']) {
    const value = ref.get(key);
    if (value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) url.searchParams.set(key, value);
  }
  return url.pathname + url.search + url.hash;
}

export default function UnifiedStandardTownHome({
  location, directoryPath, fallbackDeals, marketplacePicks, children, spotlightPhotos, spotlight, localDirectoryPreview,
}: UnifiedStandardTownHomeProps) {
  const uid = useId();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [brokenPhotos, setBrokenPhotos] = useState<Set<string>>(() => new Set());
  const townMedia = useTownHomepageMedia(location);
  const [merchant, setMerchant] = useState('');
  const [choices, setChoices] = useState<DirectoryLocation[]>([]);
  const [placeMessage, setPlaceMessage] = useState('');
  const [selectingPlace, setSelectingPlace] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [marketplaceTarget, setMarketplaceTarget] = useState<HTMLDivElement | null>(null);
  const [classifiedTarget, setClassifiedTarget] = useState<HTMLDivElement | null>(null);
  const needsMarketplace = marketplacePicks === undefined;
  const needsClassifieds = children === undefined;
  const needsNearbyEditorial = location.state === 'FL';
  const geo = useTownNearbyGeo(needsMarketplace || needsClassifieds || needsNearbyEditorial);
  const { stores } = usePublicStores();
  const fulfillment = useLocalFulfillment(location.zip);
  const offers = useHomeLocalOffers(location, fulfillment, true);
  const { specials, nearbyGroups, loading: specialsLoading } = useTownDiscoverySpecials(location);
  const { rows, loading: eventsLoading } = useBusinessActivity('events', location.state, undefined, true, location.city);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const scoped = (route: string) => inheritReferral(withDirectoryLocation(route, location), search);
  const townDealsPath = inheritReferral(directoryPath.split(/[?#]/)[0].replace(/\/$/, '') + '/deals', search);
  const marketplacePath = scoped('/marketplace?area=local&town_shop=1');
  const earnPath = scoped('/earn');
  const sellerPath = scoped('/signup?intent=sell');
  const illustrated = offers.deals.filter(deal => publicActivityPhoto(deal.image_url)).slice(0, 2);
  const native = illustrated.length ? <HomeLocalOffers location={location} stores={stores}
    offers={{ ...offers, spotlight: undefined, deals: illustrated, products: [] }} bare /> : fallbackDeals;
  const availableSpecials = specials.active || [];
  const merchants = [...new Set(availableSpecials.map(deal => deal.merchant))].slice(0, 6);
  const matches = merchant ? availableSpecials.filter(deal => deal.merchant === merchant) : availableSpecials;
  const storefrontCount = townHomepageBusinesses(stores, location).length;
  const reviewedDeals = townDirectDeals(location.state, contentSlug(location.city), now)?.deals
    .filter(deal => !availableSpecials.some(special => special.id === deal.id) && specials.next?.id !== deal.id) ?? [];
  const hasLocalDeals = Boolean(availableSpecials.length || specials.next || native || reviewedDeals.length);
  const national = currentNationalCoupons(now).find(deal => deal.id === 'mcd-medium-fries');
  const reviewedPhoto = national ? nationalCouponArt(national.id) : null;
  function approvedImage(value: string | null | undefined) {
    const photo = publicActivityPhoto(value);
    return photo && !isProductPlaceholder(photo) && !brokenPhotos.has(photo) ? photo : null;
  }
  const townPhoto = approvedImage(townMedia?.photo_url);
  function hideImage(url: string) { setBrokenPhotos(previous => new Set(previous).add(url)); }
  const businessEvents = rows.filter(row => sameSpecialTown(row, location) && isUpcomingBusinessEvent(row, now));
  const editorialEvents = selectEditorialEvents(location, businessEvents, now).filter(row => Date.parse(row.startsAt) >= now);
  const reviewedEvents = townReviewedEvents(location.state, contentSlug(location.city), now);
  const existingEventTitles = new Set([...businessEvents, ...editorialEvents].map(row => contentSlug(row.title)));
  const townEvents = (reviewedEvents?.events ?? []).filter(row => !existingEventTitles.has(contentSlug(row.title)));
  const upcoming = [
    ...businessEvents.map(row => ({ kind: 'business' as const, date: row.starts_at, row })),
    ...editorialEvents.map(row => ({ kind: 'editorial' as const, date: row.startsAt, row })),
  ].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

  function openTown(place: DirectoryLocation) {
    browseShoppingArea(place);
    setChoices([]);
    setPlaceMessage('');
    navigate(inheritReferral(withDirectoryLocation('/home', place), search));
  }
  async function changeTown(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('town') || '').trim();
    if (!value || selectingPlace) return;
    setSelectingPlace(true);
    setChoices([]);
    setPlaceMessage('Searching…');
    try {
      const results = await findShoppingAreas(value);
      if (results.length === 1) openTown(results[0]);
      else if (results.length) {
        setChoices(results.slice(0, 8));
        setPlaceMessage('Choose the matching town.');
      } else setPlaceMessage('No match. Try a ZIP code or city and state.');
    } catch {
      setPlaceMessage('Town search is unavailable. Try again in a moment.');
    } finally {
      setSelectingPlace(false);
    }
  }

  return <div className="unified-town town-standard-dark town-sunlight" aria-label={`Local highlights in ${location.city}, ${location.state}`}>
    <header className="unified-town-mast">
      <div className="town-standard-title"><p className="unified-town-kicker">Beezio · Shop Local</p><h1>Discover <span>{location.city} Local</span></h1>
        <p>Upcoming events, local deals, and independent businesses near you.</p>
      </div>
      <form className="unified-town-chooser" role="search" aria-label="Change town or ZIP" onSubmit={changeTown}>
        <label htmlFor={uid + '-town'}>Change town or ZIP</label>
        <div><input id={uid + '-town'} type="search" name="town" placeholder="City or ZIP" maxLength={80}
          autoComplete="off" required /><button type="submit" disabled={selectingPlace}>Go</button></div>
        <p role="status">{placeMessage}</p>
        {choices.length > 0 && <ul>{choices.map((place, i) => <li key={`${place.city}-${place.state}-${place.zip}-${i}`}>
          <button type="button" autoFocus={i === 0} onClick={() => openTown(place)}>{[place.city, place.state, place.zip].filter(Boolean).join(', ')}</button>
        </li>)}</ul>}
      </form>
      <nav aria-label="Town actions" className="unified-town-actions">
        <Link className="unified-town-primary" to={marketplacePath}>Shop Marketplace</Link>
        <a href={'#' + uid + '-sell'}>Sell an item</a>
        <Link to={earnPath}>Earn with Beezio</Link>
        <a href={'#' + uid + '-advertise'}>Advertise locally</a>
      </nav>
      {townPhoto ? <div className="editorial-sun-photo town-approved-photo">
        <img src={townPhoto} width="960" height="600" alt={townMedia?.photo_alt || location.city}
          onError={() => hideImage(townPhoto)} />
        <Link to={inheritReferral(directoryPath, search)}>Explore {location.city} ↗</Link>
      </div> : <div className="town-standard-mosaic town-standard-shortcuts sun-compact-shortcuts">
        <Link className="town-mosaic-primary" to={inheritReferral(directoryPath, search)}><strong>Explore {location.city} <span aria-hidden="true">↗</span></strong></Link>
        <Link to={townDealsPath}><strong>Daily Deals <span aria-hidden="true">↗</span></strong></Link>
        <Link to={scoped('/local-plan?plan=wedding')}><strong>Plan a Wedding <span aria-hidden="true">↗</span></strong></Link>
      </div>}
    </header>

    <main className="unified-town-content town-home-body">
      <TownHomeShelf area={location} directoryPath={directoryPath} />
      <div className="town-home-board">
      <div className="hm-section-heading town-home-feed-heading"><h2>Around {location.city}</h2></div>
      <section className="unified-town-section unified-town-deals" aria-labelledby={uid + '-deals'}>
        <div className="hm-section-heading"><h2 id={uid + '-deals'}>Daily Deals</h2>
          <Link className="hm-all-link" to={townDealsPath}>See all daily deals</Link></div>
        {merchants.length > 0 && <div className="town-deal-choices" aria-label="Filter daily deals by business">
          <button type="button" aria-pressed={!merchant} onClick={() => setMerchant('')}>All deals</button>
          {merchants.map(name => <button key={name} type="button" aria-pressed={merchant === name} onClick={() => setMerchant(name)}>{name}</button>)}
        </div>}
        {matches.length > 0 && <div className="unified-town-grid">{matches.map(deal =>
          <SpecialCard key={deal.id} deal={deal} city={location.city} state={location.state} upcoming={false} />)}</div>}
        {!matches.length && !merchant && specials.next && <SpecialCard deal={specials.next} city={location.city} state={location.state} upcoming /> }
        {!merchant && reviewedDeals.length > 0 && <div className="unified-town-grid">{reviewedDeals.map(featuredDeal => <article key={featuredDeal.id} className="bz-panel bz-deal-card">
          <DealCardVisual photo={featuredDeal.photo ?? null} href={inheritReferral(featuredDeal.sharePath, search)} title={featuredDeal.offer}
            label={featuredDeal.art || 'Local offer'} kind={featuredDeal.kind} />
          <div className="p-4"><p className="text-sm font-semibold">{featuredDeal.merchant}</p>
            <h3 className="font-bold"><Link className="bz-text-link" to={inheritReferral(featuredDeal.sharePath, search)}>{featuredDeal.offer}</Link></h3>
            {featuredDeal.sub && <p className="mt-1 text-sm">{featuredDeal.sub}</p>}
            <p className="mt-2 text-sm">{featuredDeal.terms}</p>
            <ActivityShareButton compact path={featuredDeal.sharePath} title={featuredDeal.offer} />
          </div></article>)}</div>}
        {!merchant && native}
        {!hasLocalDeals && !specialsLoading && !offers.loading && <p>No current specials listed in {location.city}.</p>}
      </section>
      {!hasLocalDeals && !specialsLoading && !offers.loading && needsNearbyEditorial && <TownNearbyEditorial location={location} geo={geo} now={now}
        kind="localDeals" nearbyGroups={nearbyGroups} hideNational={Boolean(national && reviewedPhoto)} />}

      <section className="unified-town-section" aria-label="Discounts and coupons">
        <div className="hm-section-heading"><h2>Discounts &amp; Coupons</h2>
          <Link className="hm-all-link" to={scoped('/deals') + '#national-coupons'}>See all coupons</Link></div>
        {national && reviewedPhoto && <PhotoFirstTownEntry photos={[reviewedPhoto.url]} fallback={null}>{(photo, onError) => <article className="unified-national-deal">
          <img src={photo} onError={onError} width="160" height="120" alt={reviewedPhoto.alt} loading="lazy" decoding="async" />
          <div><img src={reviewedPhoto.logo} alt="" width="36" height="28" className="h-7 w-9 object-contain" onError={event => { event.currentTarget.hidden = true; }} /><small>National offer · Participating locations</small><h3>{national.merchant}: {national.offer}</h3>
            <p>{national.terms}</p>
            <a href={national.url} target="_blank" rel="noreferrer">See official offer</a>
            <small>Photo: <a href={reviewedPhoto.source}>{reviewedPhoto.credit}</a> · <a href={reviewedPhoto.license}>CC BY 2.0</a></small>
          </div>
        </article>}</PhotoFirstTownEntry>}
      </section>
      <section className="unified-town-section unified-town-events" aria-labelledby={uid + '-events'}>
        <div className="hm-section-heading"><h2 id={uid + '-events'}>Upcoming Events</h2>
          <Link className="hm-all-link" to={reviewedEvents?.events.length ? inheritReferral(reviewedEvents.path, search) : scoped('/events')}>See more events</Link></div>
        {upcoming.length > 0 && <div className="unified-town-grid">{upcoming.map(item => item.kind === 'business'
          ? <BusinessActivityCards key={`business:${item.row.id}`} rows={[item.row]} stores={stores} location={location} home horizontal events />
          : <EditorialEventCard key={`editorial:${item.row.id}`} row={item.row} location={location} />)}</div>}
        {townEvents.length > 0 && <div className="unified-town-grid">{townEvents.map(row =>
          <article key={row.id} className="bz-panel overflow-hidden">
            <p className="bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950">{row.when}</p>
            <div className="p-3"><h3 className="font-bold"><Link className="bz-text-link" to={inheritReferral(row.path, search)}>{row.title}</Link></h3>
              <p className="mt-1 text-sm">{row.place}</p><ActivityShareButton compact path={row.path} title={row.title} /></div>
          </article>)}</div>}
        {!eventsLoading && !upcoming.length && !townEvents.length && <p>No upcoming events listed in {location.city}.</p>}
      </section>
      {needsNearbyEditorial && !eventsLoading && !upcoming.length && !townEvents.length &&
        <TownNearbyEditorial location={location} geo={geo} now={now} kind="upcoming" />}
      {spotlight && <div className="town-home-featured"><TownTodaySpotlight location={location} rows={spotlight} /></div>}

      <TownFeaturedShowcase location={location} stores={stores} />
      <section className="unified-town-section town-main-street" aria-labelledby={uid + '-businesses'}>
        <div className="hm-section-heading"><h2 id={uid + '-businesses'}>Shop Local Storefronts</h2>
          <Link className="hm-all-link" to={inheritReferral(directoryPath, search)}>Browse businesses</Link></div>
        <p className="town-main-street-note">Browse {location.city} before you head out. Find a shop, a place to eat, or your next local favorite.</p>
        <TownLocalBusinesses location={location} stores={stores} limit={Infinity} pathFor={scoped} />
        {localDirectoryPreview}
        {!storefrontCount && !localDirectoryPreview && <Link className="bz-text-link" to={scoped('/signup?intent=community')}>Add your business free</Link>}
      </section>

      <section className="unified-town-market" aria-label="Shop the Marketplace">
        <div className="hm-section-heading"><h2>Beezio Marketplace</h2>
          <Link className="unified-town-primary" to={marketplacePath}>Shop Marketplace</Link></div>
        {marketplacePicks}<div data-town-marketplace-picks ref={setMarketplaceTarget} hidden={!needsMarketplace} />
        <Link className="bz-text-link inline-flex min-h-11 items-center" to="/marketplace?area=nationwide">Browse the nationwide marketplace</Link>
      </section>

      <TownVisitorGuide location={location} pathFor={scoped} now={now} />
      <TownDirectStays location={location} />


      </div>

      <nav className="unified-town-classified-links town-home-realty" aria-label="Local homes and cars">
        <Link to={scoped('/real-estate')}><strong>Homes &amp; land</strong><small>Browse properties in and around {location.city}</small></Link>
        <Link to={scoped('/vehicles')}><strong>Cars &amp; trucks</strong><small>Browse vehicles in and around {location.city}</small></Link>
      </nav>
      {children}<div data-town-classified-picks ref={setClassifiedTarget} hidden={!needsClassifieds} />
      {(needsMarketplace || needsClassifieds) && marketplaceTarget && classifiedTarget &&
        <TownNearbyInventory location={location} geo={geo} compact marketplaceTarget={needsMarketplace ? marketplaceTarget : undefined} classifiedTarget={needsClassifieds ? classifiedTarget : undefined} spotlightPhotos={spotlightPhotos}
          only={!needsMarketplace ? 'classifieds' : !needsClassifieds ? 'products' : undefined} />}

      <div className="town-home-footer-panels">
      <TownPublishLinks area={location} />
      <section id={uid + '-sell'} className="unified-town-panel" aria-labelledby={uid + '-sell-title'}>
        <p className="unified-town-kicker">For everyday sellers</p><h2 id={uid + '-sell-title'}>Sell an item on Beezio</h2>
        <p>Start with one item. Add photos, set the price, and choose pickup or shipping. You don’t need a paid storefront.</p>
        <div className="unified-town-links">
          <Link className="unified-town-primary" to={sellerPath}>Create seller account</Link>
          <Link to={scoped('/business/products/add')}>Already a seller? Add a product</Link>
          <Link to={earnPath}>Earn with Beezio</Link>
        </div>
      </section>

      <section id={uid + '-advertise'} className="unified-town-panel unified-town-promote" aria-labelledby={uid + '-ad-title'}>
        <p className="unified-town-kicker">For local businesses</p><h2 id={uid + '-ad-title'}>Get your business in front of local shoppers</h2>
        <p>Start with a free directory listing. Visit Business Promotions to see available ways to feature a listing or offer.</p>
        <div className="unified-town-links">
          <Link className="unified-town-primary" to={scoped('/signup?intent=community')}>List my business free</Link>
          <Link to={sellerPath}>Open a free webstore</Link><Link to={scoped('/business/promotions')}>Open Business Promotions</Link>
        </div>
      </section>
      </div>
      <div className="unified-town-links">
        <ActivityShareButton compact path={directoryPath.split(/[?#]/)[0]} title={`Beezio in ${location.city}, ${location.state}`} />
        <ShareAndEarn targetPath={directoryPath.split(/[?#]/)[0]} />
      </div>
    </main>
  </div>;
}
