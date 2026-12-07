import DiscoveryHeader from '../components/DiscoveryHeader';
import TownDiscoveryHeading from '../components/TownDiscoveryHeading';
import { LocalPromotions } from '../components/BusinessPromotions';
import { EventSections } from '../components/BusinessEvents';
import EditorialLocalEvents from '../components/EditorialLocalEvents';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores } from '../hooks/usePublicStores';
import { useTownFeatured } from '../hooks/useTownFeatured';
import { sameSpecialTown } from '../utils/townSpecials';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { TownSpecials, useTownSpecials } from '../components/TownSpecials';
import { specialTime } from '../utils/townSpecials';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import PublicLayout from '../components/layout/PublicLayout';
import ActivityShareButton from '../components/ActivityShareButton';
import ShareAndEarn from '../components/ShareAndEarn';
import TownMapBusinesses from '../components/TownMapBusinesses';
import { readTownDirectorySnapshot } from '../utils/openStreetMapDirectory';
import { readTownPowerhouseSpotlight, spotlightKinds, townDirectoryIdentity } from '../utils/townPowerhouseSpotlight';
import { localDealLabels } from '../../shared/localDealTags';
import { listingPrice } from '../../shared/classifiedListings';
import { townSeoTitle } from '../../shared/townSeo';

type TownSnapshot = NonNullable<Awaited<ReturnType<typeof readTownDirectorySnapshot>>>;
const noRuntimeStores: PublicStore[] = [];
const sectionLabels = { deals: 'Local deals', products: 'Local products', vehicles: 'Vehicles', properties: 'Real estate' };

export default function TownDirectoryPage() {
  const { state, city } = useParams();
  const [params] = useSearchParams();
  const town = townDirectoryIdentity(state, city);
  const market = town?.market || '';
  const [now, setNow] = useState(Date.now);
  const [search, setSearch] = useState('');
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
  const townName = validTown && snapshot?.market.name?.trim() ? snapshot.market.name.trim() : town?.city || '';
  const location = town ? { city: townName, state: town.state, zip: '' } : null;
  const specials = useTownSpecials(location);
  const { stores } = usePublicStores(Boolean(town));
  const featured = useTownFeatured(location, stores);
  const { rows: eventRows } = useBusinessActivity('events', town?.state, undefined, Boolean(town), townName);
  const events = eventRows.filter(event => sameSpecialTown(event, location));
  const stateCode = town?.state;
  useEffect(() => {
    if (!townName || !stateCode) return;
    const before = document.title;
    document.title = townSeoTitle(townName, stateCode);
    return () => { document.title = before; };
  }, [townName, stateCode]);

  if (!town) return <><DiscoveryHeader /><PublicLayout><h1 className="text-2xl font-bold">Town not found</h1>
    <Link className="underline" to="/stores">Browse the business directory</Link></PublicLayout></>;

  const data = readTownPowerhouseSpotlight(validTown ? snapshot?.spotlight : undefined, market, now);
  const otherKinds = spotlightKinds.filter(kind => kind !== 'deals');
  const populated = otherKinds.some(kind => data.rows[kind].length);
  const area = new URLSearchParams({ city: townName, state: town.state });
  const browse = '/stores?' + new URLSearchParams({ city: townName, state: town.state, scope: 'local' });
  const join = new URLSearchParams({ intent: 'community', city: townName, state: town.state });
  const ref = params.get('ref');
  if (ref && /^[A-Za-z0-9_-]{1,64}$/.test(ref)) join.set('ref', ref);

  return <div className="hm-page discovery-page">
    <DiscoveryHeader area={location} />
    <div className="hm-wrap">
    <TownDiscoveryHeading place={`${townName}, ${town.state}`}
      changePath={withDirectoryLocation('/home?changeLocation=1', location)}
      actions={<ShareAndEarn targetPath={town.path} title={`Beezio in ${townName}, ${town.state}`} />} />

    <TownSpecials city={townName} state={town.state} specials={specials} home
      native={data.rows.deals.length ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.rows.deals.map(card => <li key={card.id} className="min-w-0 overflow-hidden rounded-xl border bg-white">
          <Link className="block px-3 pb-3 pt-2" to={card.href + '?' + area}>
            {card.image && <img src={card.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
              className="mb-3 aspect-video w-full rounded-md object-cover" />}
            <span className="block break-words font-semibold">{card.title}</span>
            {card.ends && <p className="text-sm text-slate-600">Ends <time dateTime={new Date(card.ends).toISOString()}>{specialTime(card.ends)}</time></p>}
            <span className="text-sm font-semibold underline">View offer</span>
          </Link>
          <div className="px-3 pb-3"><ActivityShareButton path={card.href + '?' + area} title={card.title} /></div>
        </li>)}
      </ul> : undefined}
      more={<Link className="font-semibold underline" to={'/deals?' + area}>See more deals</Link>} />

    <LocalPromotions featured={featured} />
    <EventSections rows={events} stores={stores} location={location} home />
    <EditorialLocalEvents location={location} businessEvents={events} home />
    <div className="space-y-6 py-4">
    <nav aria-label="Browse local deals by category" className="flex flex-wrap gap-2">
      {Object.entries(localDealLabels).map(([tag, label]) =>
        <Link className="inline-flex min-h-11 items-center rounded-lg border px-3 font-semibold underline"
          key={tag} to={'/deals?' + new URLSearchParams({ tag, city: townName, state: town.state })}>{label}</Link>)}
    </nav>

    {populated && <section aria-labelledby="spotlight-heading" className="space-y-4">
      <h2 id="spotlight-heading" className="text-2xl font-bold">Featured Town Offers</h2>
      <p className="text-sm text-slate-600">Spotlight listings from active Beezio Powerhouse businesses in this town. Check the listings for current availability.</p>
      {otherKinds.filter(kind => data.rows[kind].length).map(kind => <div key={kind} className="space-y-2">
        <h3 className="text-lg font-semibold">{sectionLabels[kind]}</h3>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.rows[kind].map(card => <li key={card.id} className="min-w-0 overflow-hidden rounded-xl border bg-white">
            <Link className="block px-3 pb-3 pt-2 underline" to={card.href + '?' + area}>
              {card.image && <img src={card.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                className="mb-3 aspect-video w-full rounded-md object-cover" />}
              <span className="block break-words font-semibold">{card.title}</span>
              {card.price && <span className="block text-sm">{listingPrice(card.price)}</span>}
            </Link>
            <div className="px-3 pb-3"><ActivityShareButton path={card.href + '?' + area} title={card.title} /></div>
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
        <TownMapBusinesses key={market} market={market} city={townName} state={town.state}
          query={search} stores={noRuntimeStores} preloadedPages={snapshot.pages} claimedStorePaths={data.claims} announceEmpty />
      </> : current?.market === market && current.failed
        ? <p>Could not load the town snapshot. Open the business directory to search.</p>
        : current?.market === market || !import.meta.env.VITE_SUPABASE_URL
          ? <p>This town does not have a published directory snapshot yet.</p>
          : <p role="status">Loading local businesses…</p>}
      <Link to={browse} className="underline">Open the full Beezio business directory</Link>
    </section>


    </div>
    </div>
  </div>;
}
