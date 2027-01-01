import { couponPlacement } from '../../shared/couponPlacement';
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
import TownEditorialSpotlight, { useTownEditorialSpotlight } from './TownEditorialSpotlight';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import TownLocalBusinesses from './TownLocalBusinesses';
import TownVisitorGuide from './TownVisitorGuide';
import TownDirectStays from './TownDirectStays';
import TownSourcedListings, { useSourcedTownCards } from './TownSourcedListings';
import { normalizeSourcedTitle } from '../../shared/sourcedTownListings';
import AttractionSourceLinks from './AttractionSourceLinks';
import { isAttractionPhotoHeld } from '../utils/attractionPhotoReview';
import { reviewedDealPhoto } from '../utils/reviewedDealPhoto';
import { townCardPhoto } from '../utils/townCardPhoto';
import HomeLocalOffers, { useHomeLocalOffers, useLocalFulfillment } from './HomeLocalOffers';
import TownNearbyInventory from './TownNearbyInventory';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';
import { SpecialCard, useTownDiscoverySpecials } from './TownSpecials';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores } from '../hooks/usePublicStores';
import { browseShoppingArea } from '../hooks/useShoppingArea';
import { useTownHomepageMedia } from '../hooks/useTownHomepageMedia';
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
  location, directoryPath, fallbackDeals, marketplacePicks, children, spotlightPhotos, spotlight,
}: UnifiedStandardTownHomeProps) {
  const sourcedCards = useSourcedTownCards(location);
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
  const geo = useTownNearbyGeo(needsMarketplace || needsClassifieds);
  const { stores } = usePublicStores();
  const { spotlight: editorialSpotlight, onPhotoError: hideEditorialPhoto } = useTownEditorialSpotlight(location, stores, now);
  const fulfillment = useLocalFulfillment(location.zip);
  const offers = useHomeLocalOffers(location, fulfillment, true);
  const { specials, loading: specialsLoading } = useTownDiscoverySpecials(location);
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
  const illustrated = offers.deals.filter(deal => approvedImage(deal.image_url)).slice(0, 2);
  const native = illustrated.length ? <HomeLocalOffers location={location} stores={stores}
    offers={{ ...offers, spotlight: undefined, deals: illustrated, products: [] }} bare photosOnly /> : fallbackDeals;
  const canShowSpecial = (deal: NonNullable<typeof specials.next>) => Boolean(deal.category || townCardPhoto(reviewedDealPhoto({ id: deal.id, offer: deal.title,merchant:deal.merchant,category:deal.category })?.url));
  const allSpecials = (specials.active || []).filter(canShowSpecial);
  const availableSpecials = allSpecials.filter(d=>couponPlacement(d.category)==='daily');
  const nextSpecial = specials.next && couponPlacement(specials.next.category)==='daily' && canShowSpecial(specials.next) ? specials.next : undefined;
  const merchants = [...new Set(availableSpecials.map(deal => deal.merchant))].slice(0, 6);
  const matches = merchant ? availableSpecials.filter(deal => deal.merchant === merchant) : availableSpecials;
  const directPage = townDirectDeals(location.state, contentSlug(location.city), now);
  const reviewedDeals = directPage?.deals
    .filter(deal => couponPlacement(deal.kind)==='daily' && townCardPhoto(deal.photo?.url) && !brokenPhotos.has(deal.photo?.url || '') && !availableSpecials.some(special => special.id === deal.id) && nextSpecial?.id !== deal.id) ?? [];
  const otherDirectDeals=directPage?.deals.filter(deal=>couponPlacement(deal.kind)==='daily'&&!townCardPhoto(deal.photo?.url)&&!availableSpecials.some(special=>special.id===deal.id)&&nextSpecial?.id!==deal.id&&!isAttractionPhotoHeld(deal.id))??[];
  const hasLocalDeals = Boolean(availableSpecials.length || nextSpecial || native || reviewedDeals.length || otherDirectDeals.length);
  function approvedImage(value: string | null | undefined) {
    const photo = publicActivityPhoto(value);
    return photo && !isProductPlaceholder(photo) && !brokenPhotos.has(photo) ? photo : null;
  }
  const townPhoto = approvedImage(townMedia?.photo_url);
  function hideImage(url: string) { setBrokenPhotos(previous => new Set(previous).add(url)); }
  const reviewedEvents = townReviewedEvents(location.state, contentSlug(location.city), now);
  const eventPhotos = new Set<string>();
  const upcoming = rows.filter(row => sameSpecialTown(row, location) && isUpcomingBusinessEvent(row, now))
    .sort((a,b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)).filter(row=>{
      const photo=approvedImage(row.image_url);
      if (!photo || eventPhotos.has(photo)) return false;
      eventPhotos.add(photo);
      return true;
    });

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
      <div className="town-standard-title"><p className="unified-town-kicker">Beezio · Bringing Business Back to Main Street.</p><h1>Discover <span>{location.city} Local</span></h1>
        <p><strong>Shop Local. Sell Everywhere.</strong> Buy from local shops, find restaurant specials and services, and discover what’s happening in {location.city}.</p>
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
      <div className="town-home-board">
      <section className="unified-town-section unified-town-deals" aria-labelledby={uid + '-deals'}>
        <div className="hm-section-heading"><h2 id={uid + '-deals'}>Daily Deals</h2>
          <Link className="hm-all-link" to={townDealsPath}>See all daily deals</Link></div>
        <Link className="bz-text-link town-national-coupons-link" to={inheritReferral('/national-deals', search)}>National Daily Deals</Link>
        {merchants.length > 0 && <div className="town-deal-choices" aria-label="Filter daily deals by business">
          <button type="button" aria-pressed={!merchant} onClick={() => setMerchant('')}>All deals</button>
          {merchants.map(name => <button key={name} type="button" aria-pressed={merchant === name} onClick={() => setMerchant(name)}>{name}</button>)}
        </div>}
        {matches.length > 0 && <div className="bz-flyer-grid">{matches.map(deal =>
          <SpecialCard key={deal.id} deal={deal} city={location.city} state={location.state} upcoming={false} photosOnly={!deal.category} />)}</div>}
        {!matches.length && !merchant && nextSpecial && <SpecialCard deal={nextSpecial} city={location.city} state={location.state} upcoming photosOnly={!nextSpecial.category} /> }
        {!merchant && reviewedDeals.length > 0 && <div className="bz-flyer-grid">{reviewedDeals.map(featuredDeal => <article key={featuredDeal.id} className="bz-panel bz-deal-card bz-flyer-tile" onErrorCapture={() => featuredDeal.photo && hideImage(featuredDeal.photo.url)}>
          <DealCardVisual photo={featuredDeal.photo ?? null} href={inheritReferral(featuredDeal.sharePath, search)} title={featuredDeal.offer}
            label={featuredDeal.art || 'Local offer'} kind={featuredDeal.kind} />
          <div className="p-4"><p className="text-sm font-semibold">{featuredDeal.merchant}</p>
            <h3 className="font-bold"><Link className="bz-text-link" to={inheritReferral(featuredDeal.sharePath, search)}>{featuredDeal.offer}</Link></h3>
            {featuredDeal.sub && <p className="mt-1 text-sm">{featuredDeal.sub}</p>}
            <p className="mt-2 text-sm">{featuredDeal.terms}</p>
            <ActivityShareButton compact path={featuredDeal.sharePath} title={featuredDeal.offer} />
          </div></article>)}</div>}
        {!merchant&&otherDirectDeals.length>0&&<details className="bz-source-list"><summary>More official offers ({otherDirectDeals.length})</summary><ul>{otherDirectDeals.map(deal=><li key={deal.id}><Link to={inheritReferral(deal.sharePath,search)}>{deal.offer} · {deal.merchant}</Link><small>{deal.sub} · {deal.terms}</small><a className="bz-text-link" href={deal.url}>Official offer</a><ActivityShareButton compact path={deal.sharePath} title={deal.offer}/></li>)}</ul></details>}
        {!merchant && native}
        {!hasLocalDeals && !specialsLoading && !offers.loading && <p>No photo-backed specials are featured yet. Use See all daily deals to browse local offers in {location.city}.</p>}
      </section>
      <TownFeaturedShowcase location={location} stores={stores} showEmpty editorialOwnerId={editorialSpotlight?.store.businessOwnerId}
        editorialSlot={editorialSpotlight && <TownEditorialSpotlight spotlight={editorialSpotlight} location={location} pathFor={scoped} onPhotoError={hideEditorialPhoto} />} />
      <section className="unified-town-section town-main-street" aria-labelledby={uid + '-businesses'}>
        <div className="hm-section-heading"><h2 id={uid + '-businesses'}>Shop Local Storefronts</h2>
          <Link className="hm-all-link" to={inheritReferral(directoryPath, search)}>Browse businesses</Link></div>
        <p className="town-main-street-note">Browse {location.city} before you head out. Find a shop, a place to eat, or your next local favorite.</p>
        <TownLocalBusinesses location={location} stores={stores} exclude={editorialSpotlight ? [editorialSpotlight.slug] : []} limit={6} pathFor={scoped} photosOnly />
        <Link className="bz-text-link" to={scoped('/signup?intent=community')}>Add your business free</Link>
      </section>

      <section className="unified-town-market" aria-label="Shop the Marketplace">
        <div className="hm-section-heading"><h2>Beezio Marketplace</h2>
          <Link className="unified-town-primary" to={marketplacePath}>Shop Marketplace</Link></div>
        {marketplacePicks}<div data-town-marketplace-picks ref={setMarketplaceTarget} hidden={!needsMarketplace} />
        <Link className="bz-text-link inline-flex min-h-11 items-center" to="/marketplace?area=nationwide">Browse the nationwide marketplace</Link>
      </section>

      <TownHomeShelf mainStreetNav area={location} directoryPath={directoryPath} independentDealsPath={townDealsPath} />
      <div className="hm-section-heading town-home-feed-heading"><h2>Around {location.city}</h2></div>
      <section className="unified-town-section unified-town-events" aria-labelledby={uid + '-events'}>
        <div className="hm-section-heading"><h2 id={uid + '-events'}>Upcoming Events</h2>
          <Link className="hm-all-link" to={reviewedEvents?.events.length ? inheritReferral(reviewedEvents.path, search) : scoped('/events')}>See more events</Link></div>
        {upcoming.length ? <div className="unified-town-grid">{upcoming.map(row =>
          <BusinessActivityCards key={row.id} rows={[row]} stores={stores} location={location} home horizontal events photosOnly />)}</div>
          : !eventsLoading && <p>Browse the full local events list for dates and details.</p>}
      </section>
      {spotlight && <div className="town-home-featured"><TownTodaySpotlight location={location} rows={spotlight} /></div>}

      <TownVisitorGuide location={location} pathFor={scoped} now={now} />

      <details className="town-home-secondary"><summary>More local listings &amp; places to stay</summary>
      <section className="unified-town-section town-lodging" aria-labelledby={uid + '-lodging'}>
        <div className="hm-section-heading"><h2 id={uid + '-lodging'}>Lodging</h2>
          <Link className="hm-all-link" to={scoped('/stores?directoryCategory=things-to-do&q=hotel&scope=local')}>Places to stay</Link></div>
        <div className="bz-flyer-grid">{allSpecials.filter(d=>couponPlacement(d.category)==='lodging').map(deal=><SpecialCard key={deal.id} deal={deal} city={location.city} state={location.state} upcoming={false}/>)}</div>
        <TownDirectStays location={location} embedded exclude={sourcedCards.filter(l => l.category === 'stays').map(l => normalizeSourcedTitle(l.title))} />
        <TownSourcedListings rows={sourcedCards} stays />
      </section>
      {(allSpecials.some(d=>couponPlacement(d.category)==='attractions') || Boolean(directPage?.regionalAttractions.length)) && <section className="unified-town-section"><div className="hm-section-heading"><h2>Attractions · Deals &amp; savings</h2></div><div className="bz-flyer-grid">
        {allSpecials.filter(d=>couponPlacement(d.category)==='attractions'&&!isAttractionPhotoHeld(d.id)).map(deal=><SpecialCard key={deal.id} deal={deal} city={location.city} state={location.state} upcoming={false}/>)}
        {directPage?.regionalAttractions.filter(deal=>!isAttractionPhotoHeld(deal.id)).map(deal=><div key={deal.id}><p>{deal.destination.city}, {deal.destination.state}</p><SpecialCard deal={deal} city={deal.destination.city} state={deal.destination.state} upcoming={false}/></div>)}
      </div><AttractionSourceLinks rows={[...allSpecials.filter(d=>couponPlacement(d.category)==='attractions'&&isAttractionPhotoHeld(d.id)).map(deal=>({id:deal.id,title:deal.title,merchant:deal.merchant,sourceUrl:deal.sourceUrl,place:location.city+', '+location.state,terms:deal.availabilityLabel})),...(directPage?.regionalAttractions||[]).filter(deal=>isAttractionPhotoHeld(deal.id)).map(deal=>({id:deal.id,title:deal.title,merchant:deal.merchant,sourceUrl:deal.sourceUrl,place:deal.destination.city+', '+deal.destination.state,terms:deal.availabilityLabel}))]}/></section>}
      <section className="unified-town-section town-nearby-inventory" aria-label={`${location.city} homes, land, cars, trucks and rentals`}>
        <div className="hm-section-heading"><h2>Homes, Land, Cars, Trucks &amp; Rentals</h2></div>
        <nav className="unified-town-classified-links town-home-realty" aria-label={`Browse ${location.city} listings`}>
          <Link to={scoped('/real-estate')}><strong>Homes &amp; land</strong></Link>
          <Link to={scoped('/vehicles')}><strong>Cars &amp; trucks</strong></Link>
          <Link to={scoped('/real-estate?category=rentals')}><strong>Rentals</strong></Link>
        </nav>
        {children}<div data-town-classified-picks ref={setClassifiedTarget} hidden={!needsClassifieds} />
        <TownSourcedListings rows={sourcedCards} />
      </section>

      </details>
      </div>

      {(needsMarketplace || needsClassifieds) && marketplaceTarget && classifiedTarget &&
        <TownNearbyInventory location={location} geo={geo} compact localPhotosOnly marketplaceTarget={needsMarketplace ? marketplaceTarget : undefined} classifiedTarget={needsClassifieds ? classifiedTarget : undefined} spotlightPhotos={spotlightPhotos}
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
