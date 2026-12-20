import { resolveProductImageFromList } from '../utils/imageHelpers';
import PhotoFirstTownEntry from '../components/PhotoFirstTownEntry';
import B2BTownPlacements from '../components/B2BTownPlacements';
import LocalTaggedDeals from '../components/LocalTaggedDeals';
import ShareAndEarn from '../components/ShareAndEarn';
import PoweredByBeezioBadge from '../components/PoweredByBeezioBadge';
import LocalBusinessUpdates, { useLocalBusinessUpdates } from '../components/LocalBusinessUpdates';
import TownMapBusinesses from '../components/TownMapBusinesses';
import { directoryCategories, isDirectoryCategory, publishedDirectoryMarket } from '../../shared/directoryPilot';
import ActivityShareButton from '../components/ActivityShareButton';
import FollowBusinessButton from '../components/FollowBusinessButton';
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import BusinessStartOptions from '../components/BusinessStartOptions';
import PublicLayout from '../components/layout/PublicLayout';

import { trackBusinessDirectoryEvent } from '../lib/businessDirectoryAnalytics';
import { usePublicStores } from '../hooks/usePublicStores';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useDirectoryCoordinates } from '../hooks/useDirectoryCoordinates';
import { directoryPriority, withDirectoryLocation } from '../utils/directoryLocation';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { matchesTownDirectory, townDirectoryGroups, townServiceFilters, type TownDirectoryGroup } from '../utils/townDirectory';
import { useLocalFulfillment } from '../components/HomeLocalOffers';
import { formatMoneyDisplay } from '../utils/moneyDisplay';

const serviceSearchTerms: Record<string, string[]> = {
  mowing: ['mowing', 'lawn care', 'landscaping'],
  'snow removal': ['snow removal', 'snow plow', 'snow shovel'],
  tree: ['tree care', 'tree trim', 'tree removal', 'tree service', 'arborist'],
};

const DirectoryContent: React.FC = () => {
  const { stores, loading, error, retry } = usePublicStores();
  const [params] = useSearchParams();
  const requestedBusiness = params.get('business');
  const requestedGroup = params.get('group');
  const group: TownDirectoryGroup | null = requestedGroup === 'services' || requestedGroup === 'automotive' ? requestedGroup : null;
  const serviceFilter = params.get('service');
  const [query, setQuery] = useState(params.get('q') || '');
  const [category, setCategory] = useState(params.get('category') || '');
  const { profile, user, hasRole } = useAuth();
  const location = useShoppingArea(params, user ? profile : null);
  const updates = useLocalBusinessUpdates(group ? null : location);
  const fulfillment = useLocalFulfillment(group === 'services' ? location?.zip : undefined);
  const bookable = fulfillment.services.filter(offer => !serviceFilter ||
    matchesTownDirectory('services', offer.title, serviceFilter));
  const communitySetupPath = withDirectoryLocation(user && (hasRole('seller') || hasRole('admin'))
    ? '/business/community' : '/signup?intent=community', location);
  const [scope, setScope] = useState<'all' | 'local' | 'state'>(() => group || params.get('scope') === 'local' ? 'local' : 'all');
  const market = scope === 'state' ? undefined : publishedDirectoryMarket(location, import.meta.env.VITE_DIRECTORY_PILOT_MARKETS);
  const requestedCategory = params.get('directoryCategory') || '';
  const mapCategory = group || (isDirectoryCategory(requestedCategory) ? requestedCategory : undefined);
  const coordinates = useDirectoryCoordinates(Boolean(location?.zip && stores.some(store => store.directory?.zip)));
  const areaName = location ? location.city ? `${location.city}, ${location.state}` : location.state : '';
  const matchingArea = (store: (typeof stores)[number]) => {
    if ((group || scope === 'local') && !location?.city && !location?.zip) return false;
    const directory = store.directory;
    const area = group === 'services' && !location?.zip
      ? directory && { ...directory, serviceZips: undefined }
      : directory;
    return scope === 'all' || directoryPriority(area, location, coordinates).rank <= (scope === 'local' ? 1 : 2);
  };
  const categories = [...new Set([...stores.filter(matchingArea)
    .map(store => store.directory?.category).filter((name): name is string => Boolean(name)), ...(market ? Object.values(directoryCategories) : [])])].sort();
  const visibleStores = stores.filter(store => {
    if (requestedBusiness && requestedBusiness !== store.listingId) return false;
    if (!matchingArea(store) || (group && (!store.directory || !store.storePath))) return false;
    const selectedMapCategory = mapCategory || (Object.keys(directoryCategories) as (keyof typeof directoryCategories)[]).find(key => directoryCategories[key] === category);
    if (category && !selectedMapCategory && store.directory?.category !== category) return false;
    if (selectedMapCategory && !group) {
      const label = (store.directory?.category || '').toLowerCase();
      const patterns = { restaurants: /restaurant|cafe|coffee|food|dining|bakery|bar|pizza/i, retail: /retail|shop|store|boutique|grocery/i, services: /service|contractor|cleaning|lawn/i, automotive: /auto|repair|tire|mechanic/i, vehicles: /dealer|vehicle sales/i, 'real-estate': /real estate|realty|brokerage/i, 'things-to-do': /recreation|attraction|entertainment|adventure/i };
      if (!patterns[selectedMapCategory].test(label)) return false;
    }
    const normalizedQuery = query.toLowerCase().trim();
    const directory = store.directory;
    const searchable = [store.name, store.description, directory?.category, directory?.city, directory?.state].join(' ').toLowerCase();
    if (group && !matchesTownDirectory(group, [store.name, directory?.category, store.description].join(' '), serviceFilter)) return false;
    const serviceTerms = serviceSearchTerms[normalizedQuery];
    return Array.isArray(serviceTerms)
      ? serviceTerms.some(term => searchable.includes(term))
      : normalizedQuery.split(/[\s,]+/).every(term => searchable.includes(term));
  }).map(store => ({ store, ...directoryPriority(store.directory, location, coordinates) }))
    .sort((a, b) => a.rank - b.rank || a.distance - b.distance)
    .map(item => item.store);
  const groupLink = (filter = '') => withDirectoryLocation('/stores?group=services' + (filter ? '&service=' + filter : ''), location);
  return (
    <PublicLayout>
      <header className="max-w-2xl">
        {areaName && <p className="bz-eyebrow flex items-center gap-2"><MapPin className="h-4 w-4" aria-hidden="true" /> {areaName}</p>}
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-5xl">{group ? townDirectoryGroups[group] + (location?.city ? ' in ' + location.city : '') : mapCategory ? directoryCategories[mapCategory] + (location?.city ? ' in ' + location.city : '') : location?.city ? `${location.city} Business Directory` : 'Business Directory'}</h1>
        {!group && import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' && <Link to={withDirectoryLocation("/services", location)}
          className="mt-4 inline-flex rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white">Browse bookable services</Link>}

        <nav aria-label="Business offers" className="mt-4 flex flex-wrap gap-4">
          <Link to={withDirectoryLocation("/deals", location)} className="bz-text-link">Direct Deals</Link>
          <Link to={withDirectoryLocation("/real-estate", location)} className="bz-text-link">Real Estate</Link>
          <Link to={withDirectoryLocation("/vehicles", location)} className="bz-text-link">Vehicles</Link>
          <Link to={withDirectoryLocation("/events", location)} className="bz-text-link">Events</Link>
          <Link to={withDirectoryLocation("/things-to-do", location)} className="bz-text-link">Things to Do</Link>
          {user && <Link to="/following" className="bz-text-link">My Feed</Link>}
          {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && <Link to={withDirectoryLocation("/restaurant-specials", location)} className="bz-text-link">Restaurant Specials</Link>}
        </nav>
        {location?.city && <div className="mt-4"><FollowBusinessButton city={location.city} state={location.state} /></div>}
        {areaName && <Link to={withDirectoryLocation("/?changeLocation=1", location)} className="bz-text-link mt-3">Change Location</Link>}
        <p className="mt-5 leading-7 text-slate-600">Search by business name, category, city, or state. Visit business pages to shop or contact a local provider.</p>
      </header>
      {location?.city && scope === 'local' && !serviceFilter && !query.trim() && mapCategory &&
        <LocalTaggedDeals location={location} tag={mapCategory} stores={stores} excludeProductIds={bookable.map(offer => offer.id)} />}
      {location?.city && scope === 'local' && !serviceFilter && !query.trim() && !category &&
        <B2BTownPlacements location={location} show="businesses" businessType={
          mapCategory === 'services' ? 'local_service' : mapCategory === 'retail' ? 'retail' :
          mapCategory === 'vehicles' || mapCategory === 'automotive' ? 'auto' :
          mapCategory === 'real-estate' ? 'real_estate' : mapCategory ? 'none' : undefined} />}
      {!group && <>
        <BusinessStartOptions area={location} />
        <LocalBusinessUpdates location={location} updates={updates.updates} />
      </>}
      {group === 'services' && <nav className="mt-5 flex flex-wrap gap-2" aria-label="Filter local services">
        {[['', 'All services'], ...Object.entries(townServiceFilters)].map(([filter, label]) => (
          <Link key={filter} className="min-h-11 rounded-lg border px-3 py-2 aria-[current=page]:bg-amber-100"
            aria-current={(serviceFilter || '') === filter ? 'page' : undefined} to={groupLink(filter)}>{label}</Link>
        ))}
      </nav>}
      {group === 'services' && bookable.length > 0 && <section className="mt-6" aria-labelledby="published-service-offers">
        <h2 id="published-service-offers" className="text-xl font-bold">Bookable services for {location?.zip}</h2>
        <ul className="mt-2 grid gap-3 sm:grid-cols-2">
          {bookable.map(offer => <li key={offer.id}>
            <PhotoFirstTownEntry photos={[resolveProductImageFromList(offer.images)]} fallback={
              <Link className="bz-text-link" to={withDirectoryLocation('/product/' + offer.id, location)}>{offer.title} ↗</Link>
            }>{(photo, onError) => <article className="bz-panel overflow-hidden p-3">
            <img src={photo} alt="" width="440" height="240" className="mb-2 aspect-video w-full rounded object-cover" loading="lazy" onError={onError} />
            <h3 className="font-semibold">{offer.title}</h3>
            <p>{formatMoneyDisplay(offer.price)}</p>
            {offer.zip_codes?.length ? <p className="text-sm">Service ZIP codes {offer.zip_codes.join(', ')}</p> : null}
            <Link className="bz-text-link" to={withDirectoryLocation('/product/' + offer.id, location)}>View service and booking details</Link>
            </article>}</PhotoFirstTownEntry>
          </li>)}
        </ul>
      </section>}
      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex w-full max-w-md items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
          <input aria-label="Search businesses" placeholder="Name, category, or city" value={query} onChange={event => setQuery(event.target.value)} className="min-w-0 w-full bg-transparent outline-none" />
        </label>
        {group && <Link to={communitySetupPath} className="bz-text-link">Start Your Free Business Page <ArrowRight className="h-4 w-4" /></Link>}
      </div>
      {!group && <label className="mt-4 flex flex-wrap items-center gap-3 text-sm font-semibold">
        Business area
        <select className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900" value={scope} onChange={event => { setScope(event.target.value as 'all' | 'local' | 'state'); setCategory(''); }}>
          <option value="all">All businesses</option>
          <option value="local" disabled={!location}>Nearby businesses</option>
          <option value="state" disabled={!location}>Statewide businesses</option>
        </select>
      </label>}
      {!group && !mapCategory && categories.length > 0 && (
        <div aria-label="Business categories" className="mt-4 flex flex-wrap gap-2">
          {['', ...categories].map(name => (
            <button type="button" key={name} aria-pressed={category === name}
              className={`rounded-full border px-4 py-2 text-sm ${category === name ? 'border-amber-500 bg-amber-100 font-semibold' : 'border-slate-300 bg-white'}`}
              onClick={() => setCategory(name)}>{name || 'All categories'}</button>
          ))}
        </div>
      )}
      {loading ? <p className="mt-8 text-slate-600" role="status">Loading stores…</p> : error ? (
        <div className="bz-panel mt-8 p-6" role="alert"><p>We couldn’t load the stores right now.</p><button className="bz-button bz-button-gold mt-4" onClick={retry}>Try again</button></div>
      ) : (
        <>
          {!group && !market && areaName && !query.trim() && !category && !visibleStores.some(store => directoryPriority(store.directory, location, coordinates).rank === 0) && (
            <div className="bz-panel mt-6 p-5">
              <p>Listings for {areaName} are getting started. Browse other businesses below.</p>
              <Link to={communitySetupPath} className="bz-text-link mt-2">Add your local business</Link>
            </div>
          )}
          <p className="mt-6 text-sm text-slate-500">{visibleStores.length} {visibleStores.length === 1 ? 'store' : 'stores'}</p>
          <ShareAndEarn className="mt-3" title={areaName ? `${areaName} Business Directory` : 'Beezio Business Directory'}
            targetPath={`/stores${params.size ? '?' + params.toString() : ''}`} />
          <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visibleStores.map(store => (
              <PhotoFirstTownEntry key={store.listingId || store.slug} photos={[store.cover, ...(store.gallery || []), store.image]} fallback={
                <div className="border-b border-slate-200 py-2">
                  {store.storePath ? <Link className="bz-text-link" to={withDirectoryLocation(store.storePath, location)}
                    onClick={() => trackBusinessDirectoryEvent('directory_listing_open', store.slug)}>{store.name} ↗</Link> : <strong>{store.name}</strong>}
                  {store.directory && <p className="text-sm text-slate-600">{store.directory.category} · {store.directory.city}, {store.directory.state}</p>}
                  {store.directory?.website && <a className="bz-text-link mr-3" href={store.directory.website}>Website</a>}
                  {store.directory?.phone && <a className="bz-text-link" href={`tel:${store.directory.phone}`}>Call</a>}
                  {(store.storePath||store.listingId) && <ActivityShareButton path={store.storePath||('/stores?'+new URLSearchParams({business:store.listingId!}))} title={store.name} compact />}
                </div>
              }>{(photo, onError) => <article className="bz-panel overflow-hidden">
                <div className="flex h-56 items-center justify-center bg-[#faf9f5] p-5">
                  <img src={photo} alt="" loading="lazy" onError={onError} className="h-full w-full object-contain" />
                </div>
                <div className="p-6">
                  <h2 className="text-xl font-semibold">{store.name}</h2>{!!store.gallery?.length && <div className="my-2 grid grid-cols-4 gap-2">{store.gallery.map((url,i)=><img key={i} src={url} alt={store.name+" photo "+(i+1)} loading="lazy" className="aspect-square w-full rounded object-cover"/>)}</div>}
                  {!!store.previews?.length && <div className="my-3 grid grid-cols-4 gap-2" aria-label="Products from this business">{store.previews.map(product=><Link key={product.id} to={'/product/'+product.id} title={product.title} className="overflow-hidden rounded-lg bg-slate-100"><img src={product.image} alt={product.title} loading="lazy" className="aspect-square w-full object-cover" /></Link>)}</div>}
                  {store.directory && (
                    <p className="mt-2 text-sm text-slate-600">
                      {store.directory.category} · {store.directory.city}, {store.directory.state}
                    </p>
                  )}
                  {store.directory?.publicAddress && <p className="mt-2 text-sm text-slate-600">{store.directory.publicAddress}</p>}
                  {group === 'services' && store.directory?.serviceZips && <p className="mt-2 text-sm text-slate-600">
                    Service ZIP codes {store.directory.serviceZips.split(',').join(', ')}
                  </p>}
                  {group && store.directory && store.directory.city.toLowerCase() !== location?.city.toLowerCase() && <p className="mt-2 text-sm text-slate-600">Based in {store.directory?.city}, {store.directory?.state}</p>}
                  {store.directory?.hours && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{store.directory.hours}</p>}
                  {store.description && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{store.description}</p>}
                  <div className="mt-5 flex flex-wrap gap-4">
                    {store.storePath && <Link to={withDirectoryLocation(store.storePath, location)} className="bz-text-link"
                      onClick={() => trackBusinessDirectoryEvent('directory_listing_open', store.slug)}>
                      Visit business <ArrowRight className="h-4 w-4" />
                    </Link>}
                    {group && store.directory?.website && <a className="text-sm underline" href={store.directory.website}>Website or booking</a>}
                    {store.directory?.phone && (
                      <a href={`tel:${store.directory.phone}`} className="text-sm underline">
                        {store.directory.phone.slice(-10).replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3')}
                      </a>
                    )}
                  </div>
                  {!store.storePath && store.listingId && <ActivityShareButton path={'/stores?'+new URLSearchParams({business:store.listingId})} title={store.name} compact />}
                  {store.storePath && <div className="mt-3 flex flex-wrap items-center gap-3">
                    <ActivityShareButton path={store.storePath} title={store.name} compact />
                    <ShareAndEarn targetPath={withDirectoryLocation(store.storePath, location)} title={store.name} />
                    <PoweredByBeezioBadge ownerId={store.businessOwnerId} />
                  </div>}
                </div>
              </article>}</PhotoFirstTownEntry>
            ))}
          </div>
          {!requestedBusiness && market && <TownMapBusinesses key={market + ':' + (mapCategory || '') + ':' + category} market={market} stores={stores} city={location?.city || ''} state={location?.state || ''} category={mapCategory}
            query={query} categoryFilter={category} serviceFilter={group === 'services' ? serviceFilter : null}
            announceEmpty={!visibleStores.length && !bookable.length} />}
          {!market && !visibleStores.length && !bookable.length && !fulfillment.loading && <p className="mt-8 text-slate-600">{group
            ? location?.city ? `No matching ${group === 'services' ? 'service providers' : 'automotive businesses'} in or near ${location.city} yet.` : 'Choose a town to see local listings.'
            : query.trim() ? 'No businesses match your search.' : 'New stores are coming. Browse the marketplace to see available products.'}</p>}
        </>
      )}
    </PublicLayout>
  );
};
export default function StoresPage() {
  const [params] = useSearchParams();
  return <DirectoryContent key={params.toString()} />;
}
