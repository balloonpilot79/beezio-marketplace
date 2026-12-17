import MainStreetArt from '../components/MainStreetArt';
import PhotoFirstTownEntry from '../components/PhotoFirstTownEntry';
import { townCardPhoto } from '../utils/townCardPhoto';
import { directoryCategories, isDirectoryCategory, type DirectoryCategory } from '../../shared/directoryPilot';
import DaytonaMarket from '../components/DaytonaMarket';
import TownNearbyInventory from '../components/TownNearbyInventory';
import TownNearbyEditorial from '../components/TownNearbyEditorial';
import { useTownNearbyGeo } from '../hooks/useTownNearbyGeo';
import { currentReviewedTown } from '../components/daytonaMarket.js';
import { isPilotTown, pilotTowns, type PilotTown } from '../utils/pilotTowns';
import UnifiedStandardTownHome from '../components/UnifiedStandardTownHome';
import type { DirectoryLocation } from '../utils/directoryLocation';
import DiscoveryHeader from '../components/DiscoveryHeader';
import TownDiscoveryHeading from '../components/TownDiscoveryHeading';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { specialTime } from '../utils/townSpecials';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import PublicLayout from '../components/layout/PublicLayout';
import ActivityShareButton from '../components/ActivityShareButton';
import TownMapBusinesses from '../components/TownMapBusinesses';
import { readTownDirectorySnapshot } from '../utils/openStreetMapDirectory';
import { readTownPowerhouseSpotlight, spotlightKinds, townDirectoryIdentity } from '../utils/townPowerhouseSpotlight';
import { listingPrice } from '../../shared/classifiedListings';
import { townSeoTitle } from '../../shared/townSeo';
import { useTownDiscoveryView } from '../lib/townDiscoveryAnalytics';

type TownSnapshot = NonNullable<Awaited<ReturnType<typeof readTownDirectorySnapshot>>>;
const noRuntimeStores: PublicStore[] = [];
const sectionLabels = { deals: 'Local deals', products: 'Local products', vehicles: 'Vehicles', properties: 'Real estate' };

export default function TownDirectoryPage({ homeTown, homeLocation }: { homeTown?: PilotTown; homeLocation?: DirectoryLocation } = {}) {
  const route = useParams();
  const state = homeTown ? pilotTowns[homeTown][1] : homeLocation?.state || route.state;
  const city = homeTown || (homeLocation?.city ? homeLocation.city.toLowerCase().normalize('NFKD')
    .replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : route.city);
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const showDirectory = !homeTown && !homeLocation && (params.get('view') === 'directory' || hash === '#businesses');
  const town = townDirectoryIdentity(state, city);
  const market = town?.market || '';
  const [now, setNow] = useState(Date.now);
  const nearbyGeo = useTownNearbyGeo(Boolean(town) && !showDirectory);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<DirectoryCategory | undefined>();
  const [current, setCurrent] = useState<{ market: string; data?: TownSnapshot; failed?: boolean }>();
  useEffect(() => {
    if (!market || !import.meta.env.VITE_SUPABASE_URL) return;
    const controller = new AbortController();
    void readTownDirectorySnapshot(import.meta.env.VITE_SUPABASE_URL, market, controller.signal)
      .then(data => { if (!controller.signal.aborted) setCurrent({ market, data }); })
      .catch(() => { if (!controller.signal.aborted) setCurrent({ market, failed: true }); });
    return () => controller.abort();
  }, [market]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshot = current?.market === market ? current.data : undefined;
  const validTown = snapshot?.market.state === town?.state;
  const townName = validTown && snapshot?.market.name?.trim() ? snapshot.market.name.trim() : (market === 'deland-fl' ? 'DeLand' : homeLocation?.city || town?.city || '');
  const stateCode = town?.state;
  useTownDiscoveryView(town?.state === 'FL' && !showDirectory ? { city: townName, state: town.state } : null);
  useEffect(() => {
    if (!townName || !stateCode) return;
    const before = document.title;
    document.title = townSeoTitle(townName, stateCode);
    return () => { document.title = before; };
  }, [townName, stateCode]);

  const [classifiedTarget, setClassifiedTarget] = useState<Element | null>(null);
  const [marketplaceTarget, setMarketplaceTarget] = useState<Element | null>(null);
  if (!town) return <><DiscoveryHeader /><PublicLayout><h1 className="text-2xl font-bold">Town not found</h1>
    <Link className="underline" to="/stores">Browse the business directory</Link></PublicLayout></>;

  const location = { city: townName, state: town.state, zip: homeLocation?.zip || '' };
  const directoryParams = new URLSearchParams(params);
  directoryParams.set('view', 'directory');
  const directoryPath = town.path + '?' + directoryParams;
  const data = readTownPowerhouseSpotlight(validTown ? snapshot?.spotlight : undefined, market, now);
  const localDirectoryPreview = validTown && snapshot?.pages.length
    ? <TownMapBusinesses market={market} city={townName} state={town.state} stores={noRuntimeStores}
        preloadedPages={snapshot.pages} claimedStorePaths={data.claims} preview previewDirectoryPath={directoryPath + '#businesses'} />
    : null;
  if (isPilotTown(city, town.state) && !showDirectory) {
    const daytonaOnly = city === 'daytona-beach';
    const dealKeys = data.rows.deals.map(card => card.id + ':' + (card.ends ?? 0) + ':' + card.title + ':' + (card.image ?? '')).join('|');
    const reviewed = currentReviewedTown(townName, town.state, now);
    return <><DaytonaMarket key={city + '|' + dealKeys} town={city} localDirectoryPreview={localDirectoryPreview} deals={data.rows.deals} spotlight={data.rows} setMarketplaceTarget={setMarketplaceTarget} setClassifiedTarget={setClassifiedTarget} />
      {<div className="hm-wrap town-compact-wrap">
        {!daytonaOnly && !dealKeys && !reviewed?.localDeals.length && <TownNearbyEditorial location={location} geo={nearbyGeo} now={now} kind="localDeals" />}
        {!daytonaOnly && !reviewed?.upcoming.length && <TownNearbyEditorial location={location} geo={nearbyGeo} now={now} kind="upcoming" />}
        <TownNearbyInventory location={location} geo={nearbyGeo} marketplaceTarget={marketplaceTarget} classifiedTarget={classifiedTarget} compact localPhotosOnly={daytonaOnly} spotlightPhotos={[...data.rows.properties, ...data.rows.vehicles]} />
      </div>}</>;
  }
  const otherKinds = spotlightKinds.filter(kind => kind !== 'deals');
  const populated = otherKinds.some(kind => data.rows[kind].length);
  const area = new URLSearchParams({ city: townName, state: town.state });
  const browse = '/stores?' + new URLSearchParams({ city: townName, state: town.state, scope: 'local' });
  const join = new URLSearchParams({ intent: 'community', city: townName, state: town.state });
  const ref = params.get('ref');
  if (ref && /^[A-Za-z0-9_-]{1,64}$/.test(ref)) join.set('ref', ref);

  const illustratedDeals = data.rows.deals.filter(card => townCardPhoto(card.image));
  const fallbackDeals = illustratedDeals.length ? <div className="grid gap-2">
    {illustratedDeals.slice(0,2).map(card => <PhotoFirstTownEntry key={card.id} photos={[card.image]} fallback={
      <Link className="main-street-card" to={card.href + '?' + area}><MainStreetArt category="Deals" /><strong className="main-street-copy">{card.title} ↗</strong></Link>
    }>{(photo, onError) => <article className="town-native-fallback">
      <img src={photo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={onError} />
      <Link className="font-semibold" to={card.href + '?' + area}>{card.title}
        {card.ends && <span className="block text-xs text-slate-600">Ends <time dateTime={new Date(card.ends).toISOString()}>{specialTime(card.ends)}</time></span>}
      </Link>
      <ActivityShareButton compact path={card.href + '?' + area} title={card.title} />
    </article>}</PhotoFirstTownEntry>)}
  </div> : undefined;

  if (!showDirectory) return <div className="hm-page discovery-page discovery-town-page">
    <DiscoveryHeader area={location} showSectionLinks={false} />
    <UnifiedStandardTownHome key={market} location={location} directoryPath={directoryPath} localDirectoryPreview={localDirectoryPreview}
      fallbackDeals={fallbackDeals} spotlight={data.rows} spotlightPhotos={[...data.rows.properties, ...data.rows.vehicles]} />
  </div>;

  return <div className="hm-page discovery-page discovery-town-page">
    <DiscoveryHeader area={location} showSectionLinks={false} />
    <div className="hm-wrap town-compact-wrap">
    <TownDiscoveryHeading place={`${townName}, ${town.state}`}
      changePath={withDirectoryLocation('/home?changeLocation=1', location)} />
    {showDirectory && <div className="space-y-6 py-4">
    <Link className="discovery-text-link" to={town.path}>Back to town highlights</Link>
    <div className="flex flex-wrap gap-4">
      <Link className="discovery-text-link" to={withDirectoryLocation('/real-estate', location)}>Browse local properties in {townName}</Link>
      <Link className="discovery-text-link" to={withDirectoryLocation('/vehicles', location)}>Cars &amp; dealerships</Link>
      <Link className="discovery-text-link" to={withDirectoryLocation('/local-plan', location)}>Find related businesses &amp; plan an event</Link>
    </div>

    {populated && <section aria-labelledby="spotlight-heading" className="space-y-4">
      <h2 id="spotlight-heading" className="text-2xl font-bold">Featured Town Offers</h2>
      <p className="text-sm text-slate-600">Spotlight listings from active Beezio Powerhouse businesses in this town. Check the listings for current availability.</p>
      {otherKinds.filter(kind => data.rows[kind].length).map(kind => <div key={kind} className="space-y-2">
        <h3 className="text-lg font-semibold">{sectionLabels[kind]}</h3>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.rows[kind].map(card => <li key={card.id} className="min-w-0">
            <PhotoFirstTownEntry photos={[card.image]} fallback={
              <Link className="main-street-card" to={card.href + '?' + area}><MainStreetArt category={sectionLabels[kind]} /><strong className="main-street-copy">{card.title} ↗</strong></Link>
            }>{(photo, onError) => <article className="overflow-hidden rounded-xl border bg-white">
              <Link className="block px-3 pb-3 pt-2 underline" to={card.href + '?' + area}>
                <img src={photo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={onError}
                  className="mb-3 aspect-video w-full rounded-md object-cover" />
                <span className="block break-words font-semibold">{card.title}</span>
                {card.price && <span className="block text-sm">{listingPrice(card.price)}</span>}
              </Link>
              <div className="px-3 pb-3"><ActivityShareButton path={card.href + '?' + area} title={card.title} /></div>
            </article>}</PhotoFirstTownEntry>
          </li>)}
        </ul>
      </div>)}
    </section>}

    <section className="rounded-2xl border bg-white p-5" aria-labelledby="join-directory">
      <h2 id="join-directory" className="text-xl font-bold">Missing a local spot? Add it or Claim Your Business Free</h2>
      <p className="my-2">Already listed? Find your business below and choose its claim button. Not listed yet? Add your business free.</p>
      <div className="flex flex-wrap gap-4"><Link className="font-semibold underline" to={'/signup?' + join}>Add a business free</Link>
        <a className="font-semibold underline" href="#businesses">Find a business to claim</a></div>
    </section>

    <section id="businesses" aria-labelledby="businesses-heading" className="space-y-3">
      <h2 id="businesses-heading" className="text-2xl font-bold">Browse the local business directory</h2>
      {snapshot && validTown ? <>
        <label className="block max-w-md">
          <span className="block text-sm font-medium">Search this town</span>
          <input className="block min-h-11 w-full rounded-lg border px-3" type="search" value={search}
            onChange={event => setSearch(event.target.value)} />
        </label>
        <label className="block max-w-md"><span className="block text-sm font-medium">Business category</span>
          <select className="w-full min-h-11 rounded-lg border px-3" value={category || ''}
            onChange={event => { const value = event.target.value; setCategory(isDirectoryCategory(value) ? value : undefined); }}>
            <option value="">All categories</option>
            {Object.entries(directoryCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <TownMapBusinesses key={market + (category || '')} category={category} market={market} city={townName} state={town.state}
          query={search} stores={noRuntimeStores} preloadedPages={snapshot.pages} claimedStorePaths={data.claims} announceEmpty />
      </> : current?.market === market && current.failed
        ? <p>Could not load the town snapshot. Open the business directory to search.</p>
        : current?.market === market || !import.meta.env.VITE_SUPABASE_URL
          ? <p>This town does not have a published directory snapshot yet.</p>
          : <p role="status">Loading local businesses…</p>}
      <Link to={browse} className="underline">Open the full Beezio business directory</Link>
    </section>


    </div>}
    </div>
  </div>;
}
