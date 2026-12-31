import GranvilleCountyGuide from '../components/GranvilleCountyGuide';
import { isCountyPath } from '../../shared/granvilleGuide';
import MainStreetArt from '../components/MainStreetArt';
import PhotoFirstTownEntry from '../components/PhotoFirstTownEntry';
import { townCardPhoto } from '../utils/townCardPhoto';
import { directoryCategories, isDirectoryCategory, type DirectoryCategory } from '../../shared/directoryPilot';
import DaytonaMarket from '../components/DaytonaMarket';
import TownGiveawayBanner from '../components/TownGiveawayBanner';
import { SourcedTownDirectory } from '../components/TownSourcedListings';
import TownNearbyInventory from '../components/TownNearbyInventory';
import { useTownNearbyGeo } from '../hooks/useTownNearbyGeo';
import { pilotTowns, type PilotTown } from '../utils/pilotTowns';
import type { DirectoryLocation } from '../utils/directoryLocation';
import DiscoveryHeader from '../components/DiscoveryHeader';
import TownDiscoveryHeading from '../components/TownDiscoveryHeading';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import PublicLayout from '../components/layout/PublicLayout';
import ActivityShareButton from '../components/ActivityShareButton';
import TownMapBusinesses from '../components/TownMapBusinesses';
import { readTownDirectorySnapshot, readLegacyTownHighlights, type MapBusiness } from '../utils/openStreetMapDirectory';
import { readTownPowerhouseSpotlight, spotlightKinds, townDirectoryIdentity } from '../utils/townPowerhouseSpotlight';
import { listingPrice } from '../../shared/classifiedListings';
import { townSeoTitle } from '../../shared/townSeo';
import { useTownDiscoveryView } from '../lib/townDiscoveryAnalytics';

type TownSnapshot = NonNullable<Awaited<ReturnType<typeof readTownDirectorySnapshot>>>;
const noRuntimeStores: PublicStore[] = [];
const sectionLabels = { deals: 'Local deals', products: 'Local products', vehicles: 'Vehicles', properties: 'Real estate' };

export default function TownDirectoryPage({ homeTown, homeLocation, giveawayEmbed = false }: { homeTown?: PilotTown; homeLocation?: DirectoryLocation; giveawayEmbed?: boolean } = {}) {
  const route = useParams();
  const state = homeTown ? pilotTowns[homeTown][1] : homeLocation?.state || route.state;
  const city = homeTown || (homeLocation?.city ? homeLocation.city.toLowerCase().normalize('NFKD')
    .replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : route.city);
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const showDirectory = !homeTown && !homeLocation && (params.get('view') === 'directory' || hash === '#businesses' || hash === '#sourced-listings' || Boolean(params.get('listing') && params.get('request')));
  const town = townDirectoryIdentity(state, city);
  const market = town?.market || '';
  const [now, setNow] = useState(Date.now);
  const nearbyGeo = useTownNearbyGeo(Boolean(town) && !showDirectory);
  const [search, setSearch] = useState('');
  const categoryParam = params.get('category') || '';
  const [category, setCategory] = useState<DirectoryCategory | undefined>(() => isDirectoryCategory(categoryParam) ? categoryParam : undefined);
  useEffect(() => { setCategory(isDirectoryCategory(categoryParam) ? categoryParam : undefined); }, [categoryParam, market]);
  const [current, setCurrent] = useState<{ market: string; data?: TownSnapshot; failed?: boolean }>();
  useEffect(() => {
    if (!market || isCountyPath(town?.state,city) || !import.meta.env.VITE_SUPABASE_URL) return;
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
  const [legacyHighlights, setLegacyHighlights] = useState<{ snapshot: TownSnapshot; rows: MapBusiness[] }>();
  useEffect(() => {
    if (showDirectory || !validTown || !snapshot || snapshot.highlights !== undefined || !stateCode || !townName) return;
    const controller = new AbortController();
    void readLegacyTownHighlights(snapshot.pages, townName, stateCode, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setLegacyHighlights({ snapshot, rows }); });
    return () => controller.abort();
  }, [showDirectory, validTown, snapshot, townName, stateCode]);
  const highlights = validTown ? snapshot?.highlights ?? (legacyHighlights?.snapshot === snapshot ? legacyHighlights?.rows : undefined) : undefined;
  useTownDiscoveryView(town && !showDirectory && !giveawayEmbed ? { city: townName, state: town.state } : null);
  useEffect(() => {
    if (giveawayEmbed || !townName || !stateCode) return;
    const before = document.title;
    document.title = townSeoTitle(townName, stateCode);
    return () => { document.title = before; };
  }, [townName, stateCode, giveawayEmbed]);

  const [classifiedTarget, setClassifiedTarget] = useState<Element | null>(null);
  const [marketplaceTarget, setMarketplaceTarget] = useState<Element | null>(null);
  if (isCountyPath(state,city)) return <GranvilleCountyGuide initialTown={city==='granville-county'?undefined:city} giveawayEmbed={giveawayEmbed}/>;
  if (!town) return <><DiscoveryHeader /><PublicLayout><h1 className="text-2xl font-bold">Town not found</h1>
    <Link className="underline" to="/stores">Browse the business directory</Link></PublicLayout></>;

  const location = { city: townName, state: town.state, zip: homeLocation?.zip || '' };
  const data = readTownPowerhouseSpotlight(validTown ? snapshot?.spotlight : undefined, market, now);
  if (!showDirectory) {
    const dealKeys = data.rows.deals.map(card => card.id + ':' + (card.ends ?? 0) + ':' + card.title + ':' + (card.image ?? '')).join('|');
    return <><DaytonaMarket key={market + '|' + townName + '|' + dealKeys} town={city!} location={location} deals={data.rows.deals} spotlight={data.rows} directoryHighlights={highlights} claimedStorePaths={data.claims} savingsBrands={validTown ? snapshot?.savingsBrands : undefined} giveawayEmbed={giveawayEmbed} setMarketplaceTarget={setMarketplaceTarget} setClassifiedTarget={setClassifiedTarget} />
      {<div className="hm-wrap town-compact-wrap">
        <TownNearbyInventory location={location} geo={nearbyGeo} marketplaceTarget={marketplaceTarget} classifiedTarget={classifiedTarget} compact localPhotosOnly spotlightPhotos={[...data.rows.properties, ...data.rows.vehicles]} />
      </div>}</>;
  }
  const otherKinds = spotlightKinds.filter(kind => kind !== 'deals');
  const populated = otherKinds.some(kind => data.rows[kind].length);
  const area = new URLSearchParams({ city: townName, state: town.state });
  const browse = '/stores?' + new URLSearchParams({ city: townName, state: town.state, scope: 'local' });
  const join = new URLSearchParams({ intent: 'community', city: townName, state: town.state });
  const ref = params.get('ref');
  if (ref && /^[A-Za-z0-9_-]{1,64}$/.test(ref)) join.set('ref', ref);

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

    <SourcedTownDirectory city={townName} state={town.state}/>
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

    {!giveawayEmbed && <TownGiveawayBanner area={location}/>}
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
      <p className="mt-2"><Link className="underline" to={'/site-index?state=' + town.state}>Browse more town directories in {town.state}</Link></p>
    </section>


    </div>}
    </div>
  </div>;
}
