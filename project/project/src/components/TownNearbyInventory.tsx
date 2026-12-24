import MainStreetArt from './MainStreetArt';
import { townCardPhoto } from '../utils/townCardPhoto';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { localFrontDoorScopePath } from '../utils/localFrontDoorRouting';
import { listingPath, listingPrice, listingRoot, type ListingKind } from '../../shared/classifiedListings';
import { isPublicMarketplaceProduct } from '../../shared/publicProductVisibility';
import { DIGITAL_COMMERCE_ENABLED } from '../../shared/digitalCommerce';
import { useClassifiedQuery } from '../hooks/useClassifiedQuery';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { fetchMarketplaceCatalog } from '../utils/marketplaceCatalog';
import { isDigitalMarketplaceProduct } from '../utils/marketplaceDigital';
import { marketplaceEligible, marketplaceOrigin, marketplacePoint, type MarketplaceGeo } from '../utils/marketplaceNearby';
import { rankTownRows } from '../utils/townNearby';
import { trackTownListingClick } from '../lib/townDiscoveryAnalytics';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { getBuyerFacingProductPrice } from '../utils/buyerPrice';
import type { SpotlightCard } from '../utils/townPowerhouseSpotlight';
import { formatMoneyDisplay } from '../utils/moneyDisplay';

let catalog: { data: Promise<any[]>; until: number } | undefined;
function getShoppingCatalog() {
  if (!catalog || catalog.until < Date.now()) {
    const data = fetchMarketplaceCatalog(new AbortController().signal, 'shopping').catch(error => {
      if (catalog?.data === data) catalog = undefined;
      throw error;
    });
    catalog = { data, until: Date.now() + 120_000 };
  }
  return catalog.data;
}

function townFirst<T extends { scope: number }>(items: T[]) {
  const here = items.filter(item => item.scope === 0);
  return (here.length ? here : items).slice(0, 2);
}

const classSections: ReadonlyArray<[ListingKind, string]> = [['property', 'Homes & land'], ['vehicle', 'Vehicles']];
const cardClass = 'min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3';

export default function TownNearbyInventory({ location, geo, marketplaceTarget, classifiedTarget, spotlightPhotos, compact = false, localPhotosOnly = false, only }: { location: DirectoryLocation; geo: MarketplaceGeo | null; marketplaceTarget?: Element | null; classifiedTarget?: Element | null; spotlightPhotos?: SpotlightCard[]; compact?: boolean; localPhotosOnly?: boolean; only?: 'products' | 'classifieds' }) {
  const { search } = useLocation();
  const [failedPhotos, setFailedPhotos] = useState<Set<string>>(() => new Set());
  const [scopeChoice, setScopeChoice] = useState<'local' | 'nationwide'>('local');
  const [products, setProducts] = useState<any[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    if (only === 'classifieds') return;
    let active = true;
    let retry: number | undefined;
    const load = (allowRetry: boolean) => {
      void getShoppingCatalog().then(rows => { if (active) { setProducts(rows); setCatalogStatus('ready'); } }).catch(() => {
        if (active && allowRetry) retry = window.setTimeout(() => load(false), 1500);
        else if (active) setCatalogStatus('error');
      });
    };
    load(true);
    return () => { active = false; if (retry !== undefined) window.clearTimeout(retry); };
  }, [only]);
  const point = marketplacePoint(location, geo);
  const { listings } = useClassifiedQuery('classified_town_nearby', geo && only !== 'products' ? {
    area_city: location.city, area_state: location.state, area_zip: location.zip,
    area_lat: point?.[0] ?? null, area_lon: point?.[1] ?? null,
  } : null);
  const filteredProducts = products.filter(row => isPublicMarketplaceProduct(row) &&
    (DIGITAL_COMMERCE_ENABLED || !isDigitalMarketplaceProduct(row)) && marketplaceEligible(row, location));
  const showInside = compact || Boolean(marketplaceTarget);
  const photoFor = (row: any) => townCardPhoto(resolveProductImageFromList(row.images));
  const photographed = filteredProducts.filter(row => {
    if (localPhotosOnly && !['pickup', 'both', 'shipping'].includes(row.fulfillment?.kind)) return false;
    const photo = photoFor(row);
    const price = getBuyerFacingProductPrice(row);
    return photo && !failedPhotos.has(row.id) && !row.catalog_preview && Number.isFinite(price) && price > 0;
  });
  const rankedProducts = rankTownRows(photographed, marketplaceOrigin, location, geo);
  const localProducts = rankedProducts.filter(x => x.scope === 0);
  // Keep local inventory first; when no local products are available, only show eligible shippable items.
  const shippableProducts = rankedProducts.filter(({ row, scope }) => scope !== 0 && ['shipping', 'both'].includes(row.fulfillment?.kind) && !row.catalog_preview);
  const marketplace = localFrontDoorScopePath('local', location, search);
  const nationwide = localFrontDoorScopePath('nationwide', location, search);
  useEffect(() => {
    const section = marketplaceTarget?.closest('.market-door');
    if (!localPhotosOnly || !section) return;
    const title = section.querySelector('h2');
    const subtitle = section.querySelector('.market-door-head p');
    const link = section.querySelector<HTMLAnchorElement>('.market-door-head a');
    if (title) title.textContent = scopeChoice === 'local' ? 'Shop local in ' + location.city : "Shop America's Main Streets";
    if (subtitle) subtitle.textContent = scopeChoice === 'local' ? 'Products from your hometown’s own stores.' : 'Discover products that can ship to you.';
    if (link) link.href = scopeChoice === 'local' ? marketplace : nationwide;
  }, [scopeChoice, marketplaceTarget, localPhotosOnly, location.city, marketplace, nationwide]);
  const groups = localPhotosOnly ? [
    { title: 'Shop local products', products: localProducts.slice(0, 5), path: marketplace },
    { title: 'Products that ship to your area', products: shippableProducts.slice(0, 5), path: nationwide },
  ] : [{ title: 'Marketplace picks', products: showInside ? rankedProducts.slice(0, 5) : townFirst(rankedProducts), path: marketplace }];
  const nationalMount = typeof ShadowRoot !== 'undefined' && marketplaceTarget?.getRootNode() instanceof ShadowRoot
    ? (marketplaceTarget.getRootNode() as ShadowRoot).querySelector('[data-town-national-products]') : null;
  const picks = only !== 'classifieds' && <>
    {localPhotosOnly && <div className="main-street-scope" role="group" aria-label="Shopping scope"><button type="button" aria-pressed={scopeChoice === 'local'} onClick={() => setScopeChoice('local')}>Local</button><button type="button" aria-pressed={scopeChoice === 'nationwide'} onClick={() => setScopeChoice('nationwide')}>Nationwide</button></div>}
    {localPhotosOnly && scopeChoice === 'nationwide' && catalogStatus === 'ready' && !shippableProducts.length && <p className="town-main-street-note">No other shippable products are currently listed. <Link className="bz-text-link" to={nationwide}>Browse the nationwide marketplace</Link>.</p>}
    {localPhotosOnly && scopeChoice === 'local' && catalogStatus === 'ready' && !localProducts.length && <p className="town-main-street-note"><strong>Local shopping: Coming to your town soon.</strong> We’re adding products from local businesses. {shippableProducts.length > 0 ? "In the meantime, browse products that ship to you below. " : ""}<Link className="bz-text-link" to={withDirectoryLocation('/signup?intent=sell', location)}>Open a free store</Link>, <Link className="bz-text-link" to={nationwide}>shop nationwide</Link> or <Link className="bz-text-link" to="/about#chambers">connect your Chamber</Link>.</p>}
    {localPhotosOnly && catalogStatus === 'loading' && <p role="status" className="town-main-street-note">Loading local products…</p>}
    {groups.filter(group => group.products.length > 0 && (!localPhotosOnly || scopeChoice === 'local' || group.path === nationwide)).map(({ title, products: nearbyProducts, path }) => { const rail = <section key={title} className={showInside ? "orlando-picks" : "hm-shop"} aria-label={title}>
      <div className="hm-section-heading"><h2>{title === 'Shop local products' && showInside ? 'From nearby sellers' : title}</h2><Link className="hm-all-link" to={path}>See more</Link></div>
      <div className={showInside ? "orlando-picks-row" : "grid gap-2 sm:grid-cols-2"} tabIndex={showInside ? 0 : undefined}>
        {nearbyProducts.map(({ row, origin, proximity, scope }) => {
          const image = photoFor(row);
          const seller = typeof row.profiles?.full_name === 'string' ? row.profiles.full_name.trim() : '';
          const fulfillment = row.fulfillment?.kind;
          const delivery = fulfillment === 'pickup' ? 'Local pickup' : fulfillment === 'both' && scope === 0 ? 'Pickup or shipping' : fulfillment === 'shipping' || fulfillment === 'both' ? 'Shipping available' : '';
          const productPath = withDirectoryLocation('/product/' + encodeURIComponent(row.id), location);
          const track = () => trackTownListingClick({ viewer: location, origin, kind: 'product', listingId: row.id });
          if (showInside && image) return <Link className="orlando-pick" to={productPath} key={row.id} onClick={track}>
            <img src={image} alt="" loading="lazy" decoding="async" width="108" height="68"
              onError={() => setFailedPhotos(previous => new Set(previous).add(row.id))} />
            <h3>{row.title}</h3>
            <small className="main-street-seller">{[seller, origin?.city, origin?.state].filter(Boolean).join(' · ')}</small>
            <p><strong>{formatMoneyDisplay(getBuyerFacingProductPrice(row))}</strong></p>
            <small className="main-street-fulfillment">{delivery || proximity.label}</small>
            <span className="main-street-product-action">View product →</span>
          </Link>;
          return <article key={row.id} className={cardClass}>
            {image && <img className="mb-2 aspect-video w-full rounded-lg object-cover" src={image} alt="" loading="lazy" decoding="async" onError={() => setFailedPhotos(previous => new Set(previous).add(row.id))} />}
            <p className="text-sm">{[proximity.label, delivery].filter(Boolean).join(' · ')}</p>
            {seller && <p className="text-sm font-medium">{seller}</p>}
            <h3 className="font-bold">{row.title}</h3>
            <p>{formatMoneyDisplay(getBuyerFacingProductPrice(row))}</p>
            <Link className="bz-text-link inline-flex min-h-11 items-center" to={withDirectoryLocation('/product/' + encodeURIComponent(row.id), location)}
              onClick={() => trackTownListingClick({ viewer: location, origin, kind: 'product', listingId: row.id })}>View product</Link>
          </article>;
        })}
      </div>
    </section>; return title === 'Products that ship to your area' && nationalMount && scopeChoice === 'local' && localProducts.length > 0 ? createPortal(rail, nationalMount, title) : rail; })}
    {localPhotosOnly && catalogStatus === 'error' && <p role="status" className="town-main-street-note">The product preview couldn't load. <Link className="bz-text-link" to={marketplace}>Open the marketplace</Link>.</p>}
  </>;
  const classifiedPhotos = new Map(spotlightPhotos?.map(row => [row.id, row.image]));
  const classified = only !== 'products' && classSections.map(([kind, title]) => {
      const rankedRows = rankTownRows(listings.filter(row => row.kind === kind &&
        (!localPhotosOnly || townCardPhoto(classifiedPhotos.get(row.id), ...(row.photos || [])))),
        row => ({ city: row.city, state: row.state, zip: row.zip }), location, geo);
    const ranked = localPhotosOnly ? rankedRows.filter(x => x.scope === 0).slice(0, 2) : townFirst(rankedRows);
      if (!ranked.length) return null;
      return <section className="hm-shop town-listings" data-listing-kind={kind} aria-label={title} key={kind}>
        <div className="hm-section-heading"><h2>{title}</h2>
          <Link className="hm-all-link" to={withDirectoryLocation(listingRoot(kind), location)}>{kind === 'property' ? 'Browse more properties' : 'Browse more vehicles'}</Link></div>
        <div className={classifiedTarget ? "orlando-post-grid" : "grid gap-2 sm:grid-cols-2"}>
          {ranked.map(({ row, origin, proximity }) => {
            const path = withDirectoryLocation(listingPath(kind, row.id), location);
            const originLabel = proximity.label || [row.city, row.state].filter(Boolean).join(', ');
            const track = () => trackTownListingClick({ viewer: location, origin, kind, listingId: row.id });
            return <PhotoFirstTownEntry key={row.id} photos={[classifiedPhotos.get(row.id), ...row.photos || []]} fallback={localPhotosOnly ? null :
              <div className="main-street-card"><Link to={path} onClick={track}><MainStreetArt category={kind === 'property' ? 'Homes' : 'Vehicles'} />
                <span className="main-street-copy"><strong>{row.title}</strong><small>{originLabel} · {listingPrice(row.price_cents)}</small>
                  <span className="bz-text-link">View listing <span aria-hidden="true">→</span></span></span></Link></div>
            }>{(photo, onError) => <article className={classifiedTarget ? 'orlando-classified' : cardClass}>
              <img className="town-classified-photo" width="320" height="180" src={photo} alt="" loading="lazy" onError={onError} />
              <p className="text-sm">{originLabel}</p>
              <h3 className="font-bold">{row.title}</h3><p>{listingPrice(row.price_cents)}</p>
              <Link className="bz-text-link inline-flex min-h-11 items-center" to={path} onClick={track}>View listing</Link>
            </article>}</PhotoFirstTownEntry>;
          })}
        </div>
      </section>;
    });
  return <>
    {marketplaceTarget ? createPortal(picks, marketplaceTarget) : compact && localPhotosOnly ? null : picks}
    {classifiedTarget ? createPortal(classified, classifiedTarget) : classified}
  </>;
}
