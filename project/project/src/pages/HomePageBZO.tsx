import DiscoveryHeader from '../components/DiscoveryHeader';
import TownDiscoveryHeading from '../components/TownDiscoveryHeading';
import ActivityShareButton from '../components/ActivityShareButton';
import { TownSpecials, useTownSpecials } from '../components/TownSpecials';
import LocalBusinessUpdates, { useLocalBusinessUpdates } from '../components/LocalBusinessUpdates';
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Package,
  Store,
  MapPin,
} from "lucide-react";
import { pricingExplanation } from "../components/brand/BeezioBrand";
import { orderDiscoveryProducts, rotateCatalog } from "../utils/catalogRotation";
import { useCatalogVisit } from "../hooks/useCatalogVisit";
import { fetchMarketplaceCatalog } from "../utils/marketplaceCatalog";
import { prepareHomeProducts, type HomeProduct } from "../utils/homeCatalog";
import { usePublicStores, type PublicStore } from "../hooks/usePublicStores";
import { withRecruitCode } from "../utils/referralSharing";
import { browseShoppingArea, saveShoppingArea } from "../hooks/useShoppingArea";
import { useResolvedShoppingArea } from "../hooks/useResolvedShoppingArea";
import { localFrontDoorCategoryPath } from "../utils/localFrontDoorRouting";
import HomeLocalOffers, { HomeLocalFulfillment, useHomeLocalOffers, useLocalFulfillment } from "../components/HomeLocalOffers";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { findShoppingAreas, getDeviceShoppingArea } from "../utils/homeShoppingArea";
import { HomeClassifiedRail, useHomeClassifiedListings, useLocalClassifiedListings } from '../components/ClassifiedListings';
import { TownHomeHighlights } from "../components/TownHomePreview";
import RecreationPlaces from "../components/RecreationPlaces";
import { getLocalRecreation } from "../utils/localRecreation";
import { useTownHomepageMedia } from "../hooks/useTownHomepageMedia";
import { townHomepageBusinesses } from "../utils/townHomepageMedia";
import { LocalPromotions, useFeaturedBusinesses } from '../components/BusinessPromotions';
import { useBusinessActivity } from "../hooks/useBusinessActivity";
import { useDirectoryCoordinates } from "../hooks/useDirectoryCoordinates";
import { withDirectoryLocation, directoryPriority, type DirectoryLocation } from "../utils/directoryLocation";
import { TownCategoryNav, type TownCategory } from "../components/TownMarketIntro";
import TownMapBusinesses from "../components/TownMapBusinesses";
import { publishedDirectoryMarket } from "../../shared/directoryPilot";
import HomeShoppingHeader from "../components/HomeShoppingHeader";
import { publicActivityPhoto } from "../utils/localActivity";
import BusinessStartOptions from "../components/BusinessStartOptions";
import HomeProductCard from "../components/HomeProductCard";
import "../styles/beezio-home.css";

const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    amount,
  );

function ProductImage({
  product,
  eager = false,
}: {
  product: HomeProduct;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  return product.image && !failed ? (
    <img
      src={product.image}
      alt={product.title}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
    />
  ) : (
    <div className="hm-image-placeholder">
      <Package size={36} aria-hidden="true" />
      <span>View product details</span>
    </div>
  );
}

function storeThumbnails(store: PublicStore) {
  const sources = [store.cover, store.image, ...(store.gallery || []), ...(store.previews || []).map(product => product.image)];
  return [...new Set(sources.flatMap(source => publicActivityPhoto(source) || []))];
}

function StoreThumbnail({ images }: { images: string[] }) {
  const [index, setIndex] = useState(0);
  return images[index] ? <img src={images[index]} alt="" loading="lazy" decoding="async"
    onError={() => setIndex(value => value + 1)} /> : null;
}

export default function HomePageBZO() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { area: location } = useResolvedShoppingArea(params, user ? profile : null);
  const [emptyDirectoryMarket, setEmptyDirectoryMarket] = useState<string>();
  const directoryMarket = publishedDirectoryMarket(location, import.meta.env.VITE_DIRECTORY_PILOT_MARKETS);
  const [showAreaEditor, setEditLocation] = useState(params.get("changeLocation") === "1");
  const [locationError, setLocationError] = useState('');
  const [locationChoices, setLocationChoices] = useState<DirectoryLocation[]>([]);
  const [locationPending, setLocationPending] = useState(false);
  const [makeHome, setMakeHome] = useState(false);
  const locationButton = useRef<HTMLButtonElement>(null);
  const locationInput = useRef<HTMLInputElement>(null);
  const choicesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showAreaEditor) locationInput.current?.focus();
  }, [showAreaEditor]);

  useEffect(() => {
    if (locationChoices.length > 1) choicesRef.current?.querySelector('button')?.focus();
  }, [locationChoices]);

  const resetLocationLookup = () => {
    setLocationError('');
    setLocationChoices([]);
  };

  const closeAreaEditor = () => {
    setEditLocation(false);
    resetLocationLookup();
    setMakeHome(false);
    if (locationInput.current) locationInput.current.value = '';
    locationButton.current?.focus();
  };

  const applyLocation = (chosenArea: DirectoryLocation) => {
    const next = new URLSearchParams(params);
    next.delete('changeLocation');
    next.set('city', chosenArea.city);
    next.set('state', chosenArea.state);
    if (chosenArea.zip) next.set('zip', chosenArea.zip);
    else next.delete('zip');
    browseShoppingArea(chosenArea);
    if (makeHome) saveShoppingArea(chosenArea);
    const localNext = params.get('localNext');
    const destination = localNext ? localFrontDoorCategoryPath(localNext, chosenArea, params.toString()) : null;
    if (destination) {
      navigate(destination, { replace: true });
    } else {
      next.delete('localNext');
      setParams(next, { replace: true });
    }
    closeAreaEditor();
  };

  const changeLocation = async (resolveAreas: () => Promise<DirectoryLocation[] | DirectoryLocation | null>, errorMessage: string) => {
    if (locationPending) return;
    setLocationPending(true);
    resetLocationLookup();
    try {
      const result = await resolveAreas();
      const choices = Array.isArray(result) ? result : result ? [result] : [];
      if (choices.length === 1) applyLocation(choices[0]);
      else if (choices.length > 1) setLocationChoices(choices);
      else setLocationError(errorMessage);
    } catch {
      setLocationError('Location lookup is temporarily unavailable. Try entering your city and state.');
    } finally {
      setLocationPending(false);
    }
  };
  const recruit = params.get("recruit") || params.get("influencer") || params.get("ic");
  const { stores, loading: storesLoading, error: storesError } = usePublicStores();
  const [products, setProducts] = useState<HomeProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { visit, root, backState } = useCatalogVisit(!loading && !storesLoading);
  const [category, setCategory] = useState(visit.category || "All");
  const selectCategory = (name: string) => {
    visit.category = name;
    setCategory(name);
  };
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const rows = await fetchMarketplaceCatalog(controller.signal, "home");
        if (active) setProducts(prepareHomeProducts(rows));
      } catch {
        if (active) setError(true);
      } finally {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);
  const availableProducts = useMemo(() => products.filter((product) => product.available), [products]);
  const categories = useMemo(
    () =>
      rotateCatalog(Array.from(new Set(availableProducts.map((product) => product.category))).map((id) => ({ id })), visit.hour).map(({ id }) => id).slice(
        0,
        7,
      ),
    [availableProducts, visit],
  );
  const discovery = useMemo(() => orderDiscoveryProducts(availableProducts, visit), [availableProducts, visit]);
  const coordinates = useDirectoryCoordinates(Boolean(location?.zip));
  const fulfillment = useLocalFulfillment(location?.zip);
  const citySpecials = Boolean(location?.city);
  const offers = useHomeLocalOffers(location, fulfillment, citySpecials);
  const specials = useTownSpecials(location);
  const eventResults = useBusinessActivity('events', location?.state, undefined, Boolean(location?.city), location?.city);
  const events = location ? eventResults.rows.filter(row => directoryPriority(row, location, null).rank === 0) : [];
  const featuredClassified = useHomeClassifiedListings({ location, coordinates });
  const localProperties = useLocalClassifiedListings('property', location);
  const localVehicles = useLocalClassifiedListings('vehicle', location);
  const featuredHomes = featuredClassified.listings
    .filter(item => item.kind === 'property' && Date.parse(item.featured_until || '') > Date.now()).slice(0, 1);
  const featuredVehicles = featuredClassified.listings
    .filter(item => item.kind === 'vehicle' && Date.parse(item.featured_until || '') > Date.now()).slice(0, 1);
  const updates = useLocalBusinessUpdates(location);
  const townMedia = useTownHomepageMedia(location);
  const heroBusiness = townMedia?.featured_business_owner_id
    ? townHomepageBusinesses(stores, location).find(store => store.businessOwnerId === townMedia.featured_business_owner_id)
    : undefined;
  const featuredBusinesses = useFeaturedBusinesses(location, stores, coordinates, citySpecials)
    .filter(({ store }) => !heroBusiness || store.businessOwnerId !== heroBusiness.businessOwnerId).slice(0, heroBusiness?.storePath ? 1 : 2);
  const featuredTownBusinesses = heroBusiness?.storePath
    ? [{ store: heroBusiness, path: withDirectoryLocation(heroBusiness.storePath, location) }, ...featuredBusinesses]
    : featuredBusinesses;
  const featuredStores = new Set(featuredTownBusinesses.map(({ store }) => store));
  const nearbyBusinesses = stores
    .map(store => ({
      store, ...directoryPriority(store.directory, location, coordinates),
      inPilotTown: Boolean(directoryMarket && store.directory?.city.trim().toLowerCase() === location?.city.trim().toLowerCase()
        && store.directory?.state === location?.state),
    }))
    .filter(item => item.rank < 2 || item.inPilotTown)
    .sort((a, b) => Number(b.inPilotTown) - Number(a.inPilotTown) || a.rank - b.rank || a.distance - b.distance);
  const nearbyBusinessCards = nearbyBusinesses.filter(({ store }) => !featuredStores.has(store) && store !== heroBusiness)
    .filter(({ inPilotTown }, index) => index < 6 || inPilotTown);
  const regionalProducts = discovery
    .map(product => ({ product, ...directoryPriority(product.businessLocation, location, coordinates) }))
    .filter(item => item.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.distance - b.distance);
  const shelves = [
    { title: location?.city ? `Products from ${location.city}` : "Local products", rank: 0 },
    { title: "Products from nearby towns", rank: 1 },
    { title: `More products from ${location?.state || "your state"}`, rank: 2 },
  ];
  const selected = useMemo(() => category === "All" ? discovery :
    orderDiscoveryProducts(availableProducts.filter(product => product.category === category), visit),
  [availableProducts, category, discovery, visit]);
  const localCategories = [...new Set(nearbyBusinesses.filter(item => item.rank === 0).slice(0, 12).map(({ store }) => store.directory?.category).filter(Boolean))];
  const areaName = location ? [location.city, location.state].filter(Boolean).join(', ') : '';
  const directoryPath = withDirectoryLocation(location ? '/stores?scope=local' : '/stores', location);
  const shoppingPath = (scope: 'local' | 'state' | 'nationwide', query = '') => {
    const area = new URLSearchParams({ area: scope });
    if (scope !== 'nationwide' && location) {
      area.set('state', location.state);
      if (location.city) area.set('city', location.city);
      if (location.zip) area.set('zip', location.zip);
    }
    if (query) area.set('q', query);
    return '/marketplace?' + area;
  };
  const townCategoryPaths: Record<TownCategory, string> = {
    restaurants: withDirectoryLocation('/stores?scope=local&directoryCategory=restaurants', location),
    stores: directoryPath,
    products: withDirectoryLocation('/marketplace?area=local&town_shop=1', location),
    vehicles: withDirectoryLocation('/vehicles', location),
    homes: withDirectoryLocation('/real-estate', location),
    services: withDirectoryLocation('/stores?group=services', location),
    automotive: withDirectoryLocation('/stores?group=automotive', location),
    recreation: withDirectoryLocation('/things-to-do', location),
    specials: withDirectoryLocation(import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true'
      ? '/restaurant-specials' : '/stores?scope=local&directoryCategory=restaurants', location),
    deals: withDirectoryLocation('/deals', location),
    events: withDirectoryLocation('/events', location),
  };
  const nearbyPath = withDirectoryLocation('/stores?scope=local', location);
  const recreationPath = withDirectoryLocation('/things-to-do', location);
  const recreation = getLocalRecreation(location, stores);
  const hasLocalContent = specials.active.length || specials.next || recreation.length || offers.deals.length || offers.products.length || events.length || updates.updates.length ||
    localProperties.listings.length || localVehicles.listings.length || fulfillment.services.length || fulfillment.specials.length ||
    nearbyBusinesses.some(item => item.rank === 0) || regionalProducts.some(item => item.rank === 0);
  const localLoading = storesLoading || loading || offers.loading || eventResults.loading || updates.loading || localProperties.loading || localVehicles.loading;
  const localFailed = storesError || error || offers.failed || eventResults.failed || updates.failed || localProperties.failed || localVehicles.failed;
  // The public directory verifies that each returned store has eligible listings.
  const discoveryStores = useMemo(() => rotateCatalog(
    stores.filter(store => store.storePath && !store.directory && !store.directoryOnly && store.productCount !== 0)
      .map(store => ({ ...store, id: store.slug, thumbnails: storeThumbnails(store) }))
      .filter(store => store.thumbnails.length > 0),
    visit.hour,
  ).slice(0, 2), [stores, visit]);

  return (
    <div className="hm-page discovery-page" ref={root}>
      <DiscoveryHeader area={location} showSearch={false} />
      <div className="hm-wrap">
        <HomeShoppingHeader title={null}
          onSearch={query => navigate(shoppingPath(location ? 'local' : 'nationwide', query))}
          locationControl={<button ref={locationButton} className="hm-local-location" type="button"
            aria-expanded={showAreaEditor} aria-controls="hm-area-editor" aria-disabled={locationPending}
            onClick={() => {
              if (locationPending) return;
              if (showAreaEditor) closeAreaEditor();
              else setEditLocation(true);
            }}>
            <MapPin size={18} aria-hidden="true" />
            <span>{areaName || 'Set your area'}</span>
            {areaName && <span className="hm-location-change">{showAreaEditor ? 'Close' : 'Change Location'}</span>}
          </button>}
          areaEditor={<form id="hm-area-editor" hidden={!showAreaEditor} className="hm-area-editor"
            onKeyDown={event => { if (event.key === 'Escape' && !locationPending) closeAreaEditor(); }}
            onSubmit={event => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get('area') || '');
              void changeLocation(() => findShoppingAreas(value), 'No match. Try a city name, ZIP code, or city and state like Ottumwa, IA.');
            }}>
            <label>
              City name, ZIP code, or city and state
              <input ref={locationInput} name="area" maxLength={110} required
                placeholder="Ottumwa, 52501, or Ottumwa, IA" autoComplete="off"
                onChange={resetLocationLookup} disabled={locationPending} />
            </label>
            <button className="bz-button bz-button-gold" type="submit" disabled={locationPending}>Browse</button>
            <button className="hm-device-location" type="button" disabled={locationPending}
              onClick={() => void changeLocation(getDeviceShoppingArea, 'Couldn’t find your location. Enter a city name, ZIP code, or city and state instead.')}>
              Use my location
            </button>
            <label className="hm-home-area-choice">
              <input type="checkbox" checked={makeHome} onChange={event => setMakeHome(event.target.checked)} disabled={locationPending} />
              Save as my home location
            </label>
            {locationPending && <p role="status">Finding your area…</p>}
            {locationError && <p role="alert">{locationError}</p>}
            {locationChoices.length > 1 && <div ref={choicesRef} className="w-full space-y-2" role="group" aria-labelledby="hm-city-matches">
              <p id="hm-city-matches" role="status">More than one city matched. Choose yours:</p>
              <ul className="grid max-h-56 gap-1 overflow-y-auto px-1 sm:grid-cols-2">
                {locationChoices.map(choice => <li key={choice.state}>
                  <button type="button" className="w-full rounded border border-slate-300 px-3 text-left hover:bg-amber-50"
                    onClick={() => applyLocation(choice)}>{choice.city}, {choice.state}</button>
                </li>)}
              </ul>
            </div>}
            <a className="w-full text-xs text-slate-600 underline" href="https://www.geonames.org/export/zip/"
              target="_blank" rel="noreferrer">City data: GeoNames</a>
          </form>}
          scopes={<>
            {location ? (
              <>
                <Link to={shoppingPath('local')}>Local</Link>
                <Link to={shoppingPath('state')}>Statewide</Link>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setEditLocation(true)}>Local</button>
                <button type="button" onClick={() => setEditLocation(true)}>Statewide</button>
              </>
            )}
            <Link to={shoppingPath('nationwide')}>Nationwide</Link>
          </>}
        />
        <TownDiscoveryHeading place={areaName || 'Explore your town'} changePath={withDirectoryLocation('/home?changeLocation=1', location)} />
        {citySpecials && location && <TownSpecials city={location.city} state={location.state} specials={specials} home
          native={offers.deals.length + offers.products.length > 0
            ? <HomeLocalOffers location={location} stores={stores} offers={offers} bare /> : undefined}
          more={<Link className="hm-all-link" to={townCategoryPaths.deals}>See more deals</Link>} />}
        {citySpecials && <LocalPromotions featured={featuredTownBusinesses} />}
        <TownHomeHighlights location={location} stores={stores} offers={offers} events={events} skipDeals={citySpecials} />
        <TownCategoryNav live pathFor={category => townCategoryPaths[category]} />
        {directoryMarket && emptyDirectoryMarket !== directoryMarket && <div className="mx-auto max-w-7xl px-4 py-2 text-sm">
          <Link className="bz-text-link" to={`/directory/${directoryMarket.slice(-2)}/${directoryMarket.slice(0, -3)}`}>Browse the {location?.city || 'town'} directory and featured offers</Link>
        </div>}
        {recreation.length > 0 && <section className="hm-shop" aria-labelledby="hm-recreation-heading">
          <div className="hm-section-heading">
            <h2 id="hm-recreation-heading">Things to Do</h2>
            <Link className="hm-all-link" to={recreationPath}>See all local activities <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          <RecreationPlaces places={recreation.slice(0, 3)} />
        </section>}
        {location?.city && (!directoryMarket || emptyDirectoryMarket === directoryMarket) && !hasLocalContent && !localLoading && (
          <section className="hm-shop hm-empty-town" aria-label="Local listings">
            <p>{localFailed ? `Some listings in ${areaName} couldn’t load.` : `No local listings in ${areaName} yet.`}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" className="bz-text-link" onClick={() => {
                setEditLocation(true);
                locationButton.current?.scrollIntoView({ block: 'nearest' });
              }}>Change Location</button>
              <Link className="bz-text-link" to={nearbyPath}>Browse nearby businesses</Link>
              <Link className="bz-text-link" to={shoppingPath('nationwide')}>Shop nationwide</Link>
            </div>
          </section>
        )}
        {localCategories.length > 1 && <section className="hm-shop" aria-labelledby="local-business-categories-heading">
          <div className="hm-section-heading">
            <h2 id="local-business-categories-heading">Browse local businesses by category</h2>
          </div>
          <nav className="hm-local-categories" aria-label="Local business categories">
            {localCategories.map(name => <Link key={name} to={directoryPath + (directoryPath.includes('?') ? '&' : '?') + new URLSearchParams({ category: String(name) })}>{name}</Link>)}
          </nav>
        </section>}
        {location && nearbyBusinessCards.length > 0 && (
          <section className="hm-shop" aria-label="Local and statewide shopping">
            <div className="hm-section-heading">
              <div>
                <h2>Shop near {location.city ? `${location.city}, ` : ""}{location.state}</h2>
                <p>Explore businesses in your area and nearby towns.</p>
              </div>
              <Link to={nearbyPath} className="hm-all-link">
                Browse nearby businesses <ArrowRight size={17} />
              </Link>
            </div>
            <div className="mt-6">
              <h3 className="mb-3 text-lg font-bold">Local businesses and services</h3>
                <div className="hm-store-grid">
                  {nearbyBusinessCards.map(({ store }) => {
                    const content = <>
                      {(store.cover || store.image)
                        ? <img src={store.cover || store.image || ''} alt="" loading="lazy" />
                        : <div className="hm-store-image-placeholder"><Store size={36} aria-hidden="true" /></div>}
                      <div>
                        <h4 className="font-semibold">{store.name}</h4>{!!store.gallery?.length && <div className="mt-2 grid grid-cols-4 gap-1">{store.gallery.map((url,i)=><img key={i} src={url} alt={store.name+" photo "+(i+1)} loading="lazy" className="aspect-square w-full rounded object-cover" style={{height:"auto"}}/>)}</div>}
                        {!!store.previews?.length && <div className="mt-2 grid grid-cols-4 gap-1">{store.previews.map(product=><img key={product.id} src={product.image} alt={product.title} loading="lazy" className="aspect-square w-full rounded object-cover" style={{height:'auto'}} />)}</div>}
                        <p>{store.directory?.category} · {store.directory?.city}, {store.directory?.state}</p>
                      </div>
                    </>;
                    return store.storePath
                      ? <article key={store.slug} className="hm-store-card">
                        <Link to={withDirectoryLocation(store.storePath, location)} className="hm-featured-business-link">{content}</Link>
                        <aside className="px-3 pb-3"><ActivityShareButton path={withDirectoryLocation(store.storePath, location)} title={store.name} /></aside>
                      </article>
                      : <div key={store.listingId} className="hm-store-card">{content}</div>;
                  })}
                </div>
            </div>
          </section>
        )}
        {regionalProducts.length > 0 && (
          <section className="hm-shop" aria-label="Local and statewide products">
            {shelves.map(({ title, rank }) => {
              const items = regionalProducts.filter(item => item.rank === rank).slice(0, 4);
              if (!items.length) return null;
              return (
                <div className="mt-6" key={rank}>
                  <h3 className="mb-3 text-lg font-bold">{title}</h3>
                  <div className="hm-spotlight-grid">
                    {items.map(({ product }) => (
                      <article key={product.id} className="hm-spotlight-product">
                        <Link className="hm-spotlight-link" to={`/product/${encodeURIComponent(product.id)}`} state={backState}>
                        <div className="hm-spotlight-image"><ProductImage product={product} /></div>
                        <span className="hm-spotlight-title">{product.title}</span>
                        <strong>{money(product.price)}</strong>
                        <span>{product.businessLocation?.city}, {product.businessLocation?.state}</span>
                        </Link>
                        <div className="mt-2"><ActivityShareButton path={`/product/${encodeURIComponent(product.id)}`} title={product.title} /></div>
                      </article>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        )}
        <HomeClassifiedRail kind="property" title="Local Real Estate" location={location}
          listings={localProperties.listings.filter(item => item.id !== featuredHomes[0]?.id).slice(0, 4)} />
        <HomeClassifiedRail kind="vehicle" title="Local Vehicles" location={location}
          listings={localVehicles.listings.filter(item => item.id !== featuredVehicles[0]?.id).slice(0, 4)} />
        <LocalBusinessUpdates location={location} updates={updates.updates} />
        <HomeLocalFulfillment zip={location?.zip} fulfillment={fulfillment} />
        {!citySpecials && <LocalPromotions featured={featuredBusinesses} />}
        <HomeClassifiedRail kind="property" title="Featured Real Estate" location={location} listings={featuredHomes} />
        <HomeClassifiedRail kind="vehicle" title="Featured Vehicles" location={location} listings={featuredVehicles} />
        {directoryMarket && !storesLoading && !storesError && (
          <div className="hm-shop">
            <TownMapBusinesses preview key={directoryMarket} market={directoryMarket} stores={stores} city={location?.city || ''} state={location?.state || ''} onMissing={setEmptyDirectoryMarket} />
          </div>
        )}
        <BusinessStartOptions area={location} />
        <section id="shop" className="hm-shop">
          <div className="hm-section-heading">
            <div>
              <h2>Shop the nationwide marketplace</h2>

            </div>
            <Link to="/marketplace" className="hm-all-link">
              Shop all products <ArrowRight size={17} />
            </Link>
          </div>
          <div
            id="categories"
            className="hm-categories"
            role="group"
            aria-label="Filter homepage products by category"
          >
            {["All", ...categories].map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={category === name}
                onClick={() => selectCategory(name)}
              >
                {name === "All" ? "All products" : name}
              </button>
            ))}
          </div>
          {loading ? (
            <div
              className="hm-product-grid"
              role="status"
              aria-label="Loading products"
            >
              {Array.from({ length: 5 }, (_, index) => (
                <div className="hm-skeleton" key={index}>
                  <div />
                  <span />
                  <span />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="hm-catalog-message" role="status">
              <Package size={28} />
              <h3>Let’s get those products loaded.</h3>
              <p>The catalog is taking a little longer than usual.</p>
              <button
                type="button"
                className="bz-button bz-button-ink"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Try again
              </button>
              <Link to="/marketplace">
                Open the marketplace <ArrowRight size={16} />
              </Link>
            </div>
          ) : selected.length ? (
            <div className="hm-product-grid">
              {selected.slice(0, 10).map((product) => (
                <HomeProductCard
                  key={product.id}
                  href={`/product/${encodeURIComponent(product.id)}`}
                  state={backState}
                  id={product.id}
                  image={<ProductImage product={product} />}
                  title={product.title}
                  seller={product.seller}
                  price={money(product.price)}
                  available={product.available}
                />
              ))}
            </div>
          ) : (
            <div className="hm-catalog-message">
              <h3>New finds are on their way.</h3>
              <p>Explore our stores, or bring your own products to Beezio.</p>
              <Link to="/marketplace" className="bz-button bz-button-ink">
                Explore the marketplace
              </Link>
            </div>
          )}
          {selected.length > 10 && (
            <Link
              to={
                category === "All"
                  ? "/marketplace"
                  : `/marketplace?category=${encodeURIComponent(category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))}`
              }
              className="bz-button bz-button-ink hm-more"
            >
              See more products <ArrowRight size={17} />
            </Link>
          )}
        </section>
        {(storesLoading || discoveryStores.length > 0) && (
          <section id="stores" className="hm-stores-section" aria-labelledby="home-stores-title">
            <div className="hm-section-heading">
              <div>
                <h2 id="home-stores-title">Discover more stores</h2>
              </div>
              <Link to="/stores" className="hm-all-link">
                Browse all stores <ArrowRight size={17} />
              </Link>
            </div>
            {storesLoading && <p role="status">Loading stores…</p>}
            <div className="hm-store-grid">
              {discoveryStores.map((store) => (
                <article key={store.slug} className="hm-store-card">
                <Link to={store.storePath!} className="hm-featured-business-link">
                  <StoreThumbnail images={store.thumbnails} />
                  <div>
                    <h3>{store.name}</h3>
                    {store.description && <p>{store.description}</p>}
                  </div>
                </Link>
                <aside className="px-3 pb-3"><ActivityShareButton path={store.storePath!} title={store.name} /></aside>
                </article>
              ))}
            </div>
          </section>
        )}
        <p className="hm-build-note">Free storefronts. No listing fees or monthly subscriptions.</p>
        <nav id="start" aria-label="Sell on Beezio" className="flex flex-wrap gap-x-5 gap-y-3 py-3 text-sm">
          {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && <Link to="/sell-local" className="bz-text-link">Sell an item locally</Link>}
          <Link to={withRecruitCode("/signup?intent=earn", recruit)} className="bz-text-link">Become an affiliate</Link>
        </nav>
        <details className="hm-pricing">
          <summary>What does it cost to join Beezio?</summary>
          <p>{pricingExplanation}</p>
          <p>
            Affiliate earnings come from eligible sales. Earnings
            are not guaranteed and are subject to returns and payout terms.
          </p>
          <div className="flex flex-wrap gap-x-5">
            <Link to="/how-it-works">
              Understand the Beezio model <ArrowRight size={16} />
            </Link>
            <Link to="/referrals">Referral Program <ArrowRight size={16} /></Link>
          </div>
        </details>
      </div>
    </div>
  );
}
