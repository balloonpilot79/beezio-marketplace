import LocalBusinessUpdates, { useLocalBusinessUpdates } from '../components/LocalBusinessUpdates';
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Globe,
  Package,
  Store,
  MapPin,
} from "lucide-react";
import { pricingExplanation } from "../components/brand/BeezioBrand";
import { orderDiscoveryProducts, rotateCatalog } from "../utils/catalogRotation";
import { useCatalogVisit } from "../hooks/useCatalogVisit";
import { fetchMarketplaceCatalog } from "../utils/marketplaceCatalog";
import { prepareHomeProducts, type HomeProduct } from "../utils/homeCatalog";
import { usePublicStores } from "../hooks/usePublicStores";
import { withRecruitCode } from "../utils/referralSharing";
import { useShoppingArea, browseShoppingArea, saveShoppingArea } from "../hooks/useShoppingArea";
import HomeLocalOffers, { HomeLocalFulfillment, useHomeLocalOffers, useLocalFulfillment } from "../components/HomeLocalOffers";
import { useAuth } from "../contexts/AuthContextMultiRole";
import { getDeviceShoppingArea, loadApproximateShoppingArea, resolveShoppingArea } from "../utils/homeShoppingArea";
import { HomeClassifiedRail, useHomeClassifiedListings, useLocalClassifiedListings } from '../components/ClassifiedListings';
import { EventSections } from "../components/BusinessEvents";
import RecreationPlaces from "../components/RecreationPlaces";
import { getLocalRecreation } from "../utils/localRecreation";
import { useTownHomepageMedia } from "../hooks/useTownHomepageMedia";
import { townHomepageBusinesses } from "../utils/townHomepageMedia";
import { LocalPromotions, useFeaturedBusinesses } from '../components/BusinessPromotions';
import { useBusinessActivity } from "../hooks/useBusinessActivity";
import { useDirectoryCoordinates } from "../hooks/useDirectoryCoordinates";
import { withDirectoryLocation, directoryLocationPath, directoryPriority, type DirectoryLocation } from "../utils/directoryLocation";
import { TownCategoryNav, TownMarketIntro, type TownCategory } from "../components/TownMarketIntro";
import HomeShoppingHeader from "../components/HomeShoppingHeader";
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

const paths = [
  {
    title: "Put your business on Beezio.",
    label: "For local businesses",
    text: "Publish a free business page and share local updates and events. Add products or affiliates whenever you want.",
    signup: "/signup?intent=community" as const,
    href: "/sellers",
    action: "Start Your Free Business Page",
    icon: Store,
    tone: "seller",
  },
  {
    title: "Promote products as an affiliate.",
    label: "For affiliates",
    text: "Build your own free storefront with products from Beezio sellers. Earn commissions on qualifying sales you bring in, while the seller fulfills the order.",
    signup: "/signup?intent=earn" as const,
    href: "/affiliates",
    action: "Become an affiliate",
    icon: Globe,
    tone: "affiliate",
  },
];

export default function HomePageBZO() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile, hasRole } = useAuth();
  const savedArea = useShoppingArea(params, user ? profile : null);
  const [approximateArea, setApproximateArea] = useState<DirectoryLocation | null>(null);
  const location = savedArea || approximateArea;
  const [showAreaEditor, setEditLocation] = useState(params.get("changeLocation") === "1");
  const [locationError, setLocationError] = useState('');
  const [locationPending, setLocationPending] = useState(false);
  const [makeHome, setMakeHome] = useState(false);
  const locationButton = useRef<HTMLButtonElement>(null);
  const locationInput = useRef<HTMLInputElement>(null);

  const needsApproximateArea = !savedArea;
  useEffect(() => {
    if (!needsApproximateArea) return;
    const controller = new AbortController();
    loadApproximateShoppingArea(controller.signal)
      .then(area => { if (!controller.signal.aborted) setApproximateArea(area); })
      .catch(() => { /* Browsing remains available when location is unknown. */ });
    return () => controller.abort();
  }, [needsApproximateArea]);

  useEffect(() => {
    if (showAreaEditor) locationInput.current?.focus();
  }, [showAreaEditor]);

  const closeAreaEditor = () => {
    setEditLocation(false);
    setLocationError('');
    setMakeHome(false);
    if (locationInput.current) locationInput.current.value = '';
    locationButton.current?.focus();
  };

  const changeLocation = async (resolveArea: () => Promise<DirectoryLocation | null>, errorMessage: string) => {
    setLocationPending(true);
    setLocationError('');
    try {
      const chosenArea = await resolveArea();
      if (!chosenArea) {
        setLocationError(errorMessage);
        return;
      }
      const next = new URLSearchParams(params);
      next.delete('changeLocation');
      next.set('city', chosenArea.city);
      next.set('state', chosenArea.state);
      if (chosenArea.zip) next.set('zip', chosenArea.zip);
      else next.delete('zip');
      browseShoppingArea(chosenArea);
      if (makeHome) saveShoppingArea(chosenArea);
      setParams(next, { replace: true });
      closeAreaEditor();
    } catch {
      setLocationError(errorMessage);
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
  const offers = useHomeLocalOffers(location, fulfillment);
  const eventResults = useBusinessActivity('events', location?.state);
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
  const featuredBusinesses = useFeaturedBusinesses(location, stores, coordinates)
    .filter(({ store }) => store !== heroBusiness).slice(0, heroBusiness ? 1 : 2);
  const featuredStores = new Set(featuredBusinesses.map(({ store }) => store));
  const nearbyBusinesses = stores
    .map(store => ({ store, ...directoryPriority(store.directory, location, coordinates) }))
    .filter(item => item.rank < 2)
    .sort((a, b) => a.rank - b.rank || a.distance - b.distance);
  const nearbyBusinessCards = nearbyBusinesses.filter(({ store }) => !featuredStores.has(store) && store !== heroBusiness).slice(0, 6);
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
  const directoryPath = directoryLocationPath(location, location?.zip);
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
  const communityPath = withDirectoryLocation(
    user && (hasRole('seller') || hasRole('admin')) ? '/business/community' : withRecruitCode('/signup?intent=community', recruit),
    location,
  );
  const townCategoryPaths: Record<TownCategory, string> = {
    restaurants: withDirectoryLocation('/stores?q=restaurant', location),
    stores: directoryPath,
    products: shoppingPath(location ? 'local' : 'nationwide'),
    vehicles: withDirectoryLocation('/vehicles', location),
    homes: withDirectoryLocation('/real-estate', location),
    services: import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true'
      ? withDirectoryLocation('/services', location) : withDirectoryLocation('/stores?q=service', location),
    deals: withDirectoryLocation('/deals', location),
    events: withDirectoryLocation('/events', location),
  };
  const nearbyPath = withDirectoryLocation('/stores?scope=local', location);
  const servicePath = (query: string) => withDirectoryLocation(
    '/stores?' + new URLSearchParams({ q: query, ...(location ? { scope: 'local' } : {}) }),
    location,
  );
  const recreationPath = withDirectoryLocation('/things-to-do', location);
  const recreation = getLocalRecreation(location, stores);
  const hasLocalContent = recreation.length || offers.deals.length || offers.products.length || events.length || updates.updates.length ||
    localProperties.listings.length || localVehicles.listings.length || fulfillment.services.length || fulfillment.specials.length ||
    nearbyBusinesses.some(item => item.rank === 0) || regionalProducts.some(item => item.rank === 0);
  const localLoading = storesLoading || loading || offers.loading || eventResults.loading || updates.loading || localProperties.loading || localVehicles.loading;
  const localFailed = storesError || error || offers.failed || eventResults.failed || updates.failed || localProperties.failed || localVehicles.failed;
  const pairHighlights = offers.deals.length + offers.products.length === 1 && events.length === 1;
  // The public directory verifies that each returned store has eligible listings.
  const discoveryStores = useMemo(() => rotateCatalog(
    stores.filter((store) => store.storePath && !store.directory && !store.directoryOnly && store.productCount !== 0).map((store) => ({ ...store, id: store.slug })),
    visit.hour,
  ).slice(0, 2), [stores, visit]);

  return (
    <div className="hm-page" ref={root}>
      <div className="hm-wrap">
        <HomeShoppingHeader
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
              void changeLocation(() => resolveShoppingArea(value), 'Enter a valid ZIP code or a city and state, like Ottumwa, IA.');
            }}>
            <label>
              City, state or ZIP code
              <input ref={locationInput} name="area" maxLength={110} required
                placeholder="Ottumwa, IA or 52501" disabled={locationPending} />
            </label>
            <button className="bz-button bz-button-gold" type="submit" disabled={locationPending}>Browse</button>
            <button className="hm-device-location" type="button" disabled={locationPending}
              onClick={() => void changeLocation(getDeviceShoppingArea, 'Couldn’t find your location. Enter your city and state or ZIP code instead.')}>
              Use my location
            </button>
            <label className="hm-home-area-choice">
              <input type="checkbox" checked={makeHome} onChange={event => setMakeHome(event.target.checked)} disabled={locationPending} />
              Save as my home location
            </label>
            {locationPending && <p role="status">Finding your area…</p>}
            {locationError && <p role="alert">{locationError}</p>}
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
        <TownMarketIntro place={areaName || 'Beezio Marketplace and Directory'}
          deals={townCategoryPaths.deals} directory={directoryPath}
          photo={townMedia?.photo_url ? { url: townMedia.photo_url, alt: townMedia.photo_alt } : undefined}
          featuredBusiness={heroBusiness?.storePath ? {
            name: heroBusiness.name, category: heroBusiness.directory?.category || '',
            image: heroBusiness.cover || heroBusiness.image || '',
            path: withDirectoryLocation(heroBusiness.storePath, location),
          } : undefined} />
        <TownCategoryNav pathFor={category => townCategoryPaths[category]} />
        <nav className="hm-shop hm-local-categories" aria-label="Local activities and services">
          <Link to={servicePath('mowing')}>Lawn mowing</Link>
          <Link to={servicePath('snow removal')}>Snow removal</Link>
          <Link to={servicePath('tree')}>Tree care</Link>
          <Link to={recreationPath}>Things to Do</Link>
        </nav>
        <div className={pairHighlights ? 'hm-paired-highlights' : undefined}>
          <HomeLocalOffers location={location} stores={stores} offers={offers} />
          <EventSections location={location} stores={stores} rows={events} home />
        </div>
        {recreation.length > 0 && <section className="hm-shop" aria-labelledby="hm-recreation-heading">
          <div className="hm-section-heading">
            <h2 id="hm-recreation-heading">Things to Do</h2>
            <Link className="hm-all-link" to={recreationPath}>See all local activities <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          <RecreationPlaces places={recreation.slice(0, 3)} />
        </section>}
        {location?.city && !hasLocalContent && !localLoading && (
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
        <nav className="hm-shop flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Business directory and signup">
          {(!location?.city || hasLocalContent) && <Link to={directoryPath} className="bz-text-link">Business directory</Link>}
          <Link to={communityPath} className="bz-text-link">Start Your Free Business Page</Link>
          <Link to={withRecruitCode("/signup?intent=sell", recruit)} className="bz-text-link">Open an Online Store</Link>
        </nav>
        {Boolean(hasLocalContent) && <section className="hm-shop" aria-label="Shop local sellers">
          <div className="hm-section-heading">
            <h2>Shop local sellers</h2>
          </div>
          <nav className="hm-local-categories" aria-label="Local business categories">
            {localCategories.map(name => <Link key={name} to={directoryPath + (directoryPath.includes('?') ? '&' : '?') + new URLSearchParams({ category: String(name) })}>{name}</Link>)}
            {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && <Link to="/sell-local">Sell an item locally</Link>}
            <Link to={withDirectoryLocation("/deals", location)}>Direct Deals</Link>
            {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && (
              <Link to={`/restaurant-specials?zip=${location?.zip || ''}`}>Restaurant Specials</Link>
            )}
            {import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' && (
              <Link to={`/services?zip=${location?.zip || ''}`}>Book Local Services</Link>
            )}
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
                      ? <Link key={store.slug} to={withDirectoryLocation(store.storePath, location)} className="hm-store-card">{content}</Link>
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
                      <Link key={product.id} to={`/product/${encodeURIComponent(product.id)}`} state={backState}
                        className="hm-spotlight-product">
                        <div className="hm-spotlight-image"><ProductImage product={product} /></div>
                        <span className="hm-spotlight-title">{product.title}</span>
                        <strong>{money(product.price)}</strong>
                        <span>{product.businessLocation?.city}, {product.businessLocation?.state}</span>
                      </Link>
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
        <LocalPromotions featured={featuredBusinesses} />
        <HomeClassifiedRail kind="property" title="Featured Real Estate" location={location} listings={featuredHomes} />
        <HomeClassifiedRail kind="vehicle" title="Featured Vehicles" location={location} listings={featuredVehicles} />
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
                <Link key={store.slug} to={store.storePath!} className="hm-store-card">
                  {(store.cover || store.image)
                    ? <img src={store.cover || store.image || ''} alt="" loading="lazy" />
                    : <div className="hm-store-image-placeholder"><Store size={36} aria-hidden="true" /></div>}
                  <div>
                    <h3>{store.name}</h3>
                    {store.description && <p>{store.description}</p>}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
        <p className="hm-build-note">Free storefronts. No listing fees or monthly subscriptions.</p>
        <section
          id="start"
          aria-label="Start your business on Beezio"
          className="hm-business-paths"
        >
          {paths.map(
            ({ label, title, text, href, signup, action, icon: Icon, tone }) => (
              <article className={`hm-path hm-path-${tone}`} key={label}>
                <div className="hm-path-top">
                  <Icon size={20} aria-hidden="true" />
                  <p className="hm-kicker">{label}</p>
                </div>
                <h2>{title}</h2>
                <p>{text}</p>
                <div className="hm-path-actions">
                  <Link to={tone === "seller" ? communityPath : withRecruitCode(signup, recruit)}>{action}<ArrowRight size={15} /></Link>
                  {tone === "seller"
                    ? <Link to={withRecruitCode("/signup?intent=sell", recruit)} className="hm-path-learn">Open an online store</Link>
                    : <Link to={href} className="hm-path-learn">How it works</Link>}
                </div>
              </article>
            ),
          )}
        </section>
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
