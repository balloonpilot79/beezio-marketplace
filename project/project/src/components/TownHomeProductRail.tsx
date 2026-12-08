import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { allowsProductDistribution } from '../../shared/marketplaceDistribution';
import type { OfferFulfillment } from '../../shared/marketplaceOffers';
import { isPublicMarketplaceProduct } from '../../shared/publicProductVisibility';
import { useDirectoryCoordinates } from '../hooks/useDirectoryCoordinates';
import { getBuyerFacingProductPrice } from '../utils/buyerPrice';
import { directoryPriority, withDirectoryLocation, type DirectoryLocation, type ZipCoordinates } from '../utils/directoryLocation';
import { isProductPlaceholder, normalizeProductImages } from '../utils/imageHelpers';
import { formatMoneyDisplay } from '../utils/moneyDisplay';

type PreviewProduct = Parameters<typeof getBuyerFacingProductPrice>[0] & {
  id: string; title: string; images?: string[]; image?: string; fulfillment?: OfferFulfillment;
  distribution_scope?: unknown;
  business_location?: DirectoryLocation; local_seller_type?: string; is_digital?: boolean; catalog_preview?: boolean;
  stock_quantity?: number | null; total_inventory?: number | null; in_stock?: boolean; track_inventory?: boolean;
};

function availableNow(startsAt: string | undefined, endsAt: string | undefined, now: number) {
  return (!startsAt || Date.parse(startsAt) <= now) && (!endsAt || Date.parse(endsAt) > now);
}

type ProductScope = 'local' | 'statewide' | 'nationwide';

const scopeOrder: Record<ProductScope, number> = { local: 0, statewide: 1, nationwide: 2 };
const scopeTitles: Record<ProductScope, string> = {
  local: 'Local products', statewide: 'Products in your state', nationwide: 'Nationwide products',
};

function productScope(origin: { city?: string; state?: string; zip?: string } | undefined, area: DirectoryLocation | null): ProductScope {
  if (!origin?.state || !area?.state || origin.state.toUpperCase() !== area.state.toUpperCase()) return 'nationwide';
  if ((origin.zip && area.zip && origin.zip === area.zip) ||
      (origin.city && area.city && origin.city.trim().toLowerCase() === area.city.trim().toLowerCase())) return 'local';
  return 'statewide';
}

function chooseScope<T extends { scope: ProductScope; rank: number; distance: number }>(eligible: T[]) {
  const ordered = [...eligible].sort((a, b) => scopeOrder[a.scope] - scopeOrder[b.scope] ||
    a.rank - b.rank || a.distance - b.distance);
  return ordered.filter(card => card.scope === ordered[0]?.scope).slice(0, 6);
}

async function loadPreviewCatalog(signal: AbortSignal) {
  const products = new Map<string, PreviewProduct>();
  let offset: number | null = 0;
  while (offset !== null) {
    const response = await fetch('/api/public/marketplace/products?page_size=160&view=shopping&offset=' + offset, { signal });
    if (!response.ok) throw new Error('Catalog unavailable');
    const payload = await response.json();
    if (!Array.isArray(payload?.products)) throw new Error('Catalog unavailable');
    for (const row of payload.products) if (row?.id) products.set(row.id, row);
    const next = payload.next_offset;
    offset = typeof next === 'number' && Number.isSafeInteger(next) && next > offset ? next : null;
  }
  return [...products.values()];
}

function rankProduct(row: PreviewProduct, area: DirectoryLocation | null, coordinates: ZipCoordinates | null, now: number) {
  const delivery = row.fulfillment;
  const stock = row.stock_quantity ?? row.total_inventory;
  if (row.track_inventory !== false && (stock == null ? row.in_stock === false : stock <= 0)) return null;
  if (!row.id || !row.title?.trim() || row.catalog_preview || row.is_digital || !delivery || !isPublicMarketplaceProduct(row)) return null;
  if (delivery.kind === 'pickup' || delivery.kind === 'both') {
    if (!availableNow(delivery.startsAt, delivery.endsAt, now)) return null;
    const inPickupArea = area && area.state === delivery.state && (delivery.zipCodes.length
      ? delivery.zipCodes.includes(area.zip)
      : Boolean(area.city && delivery.city && area.city.trim().toLowerCase() === delivery.city.trim().toLowerCase()));
    if (inPickupArea && allowsProductDistribution(row.distribution_scope, { city: delivery.city, state: delivery.state, zip: delivery.zipCodes[0] }, area, 'local')) return { scope: 'local' as const, rank: 0, distance: 0, label: 'Local pickup available' };
    if (delivery.kind === 'pickup') return null;
  } else if (delivery.kind !== 'shipping') {
    return null;
  }
  const origin = ('region' in delivery ? delivery.region : undefined) ||
    (row.local_seller_type === 'business' ? row.business_location : undefined);
  const scope = productScope(origin, area);
  if (!allowsProductDistribution(row.distribution_scope, origin, area, scope === 'statewide' ? 'state' : scope)) return null;
  const priority = directoryPriority(origin, area, coordinates);
  return { ...priority, scope, label: origin?.city && origin.state
    ? 'Ships from ' + origin.city + ', ' + origin.state : 'Shipping available' };
}

export default function TownHomeProductRail({ area, marketplacePath }: { area: DirectoryLocation | null; marketplacePath: string }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [mobile, setMobile] = useState(false);
  const [near, setNear] = useState(false);
  const [rows, setRows] = useState<PreviewProduct[]>([]);
  const [failedPhotos, setFailedPhotos] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const query = window.matchMedia('(max-width: 550px)');
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!mobile || near || !sentinel.current) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); observer.disconnect(); }
    }, { rootMargin: '240px' });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [mobile, near]);
  useEffect(() => {
    if (!mobile || !near) return;
    const controller = new AbortController();
    loadPreviewCatalog(controller.signal)
      .then(products => {
        if (!controller.signal.aborted) setRows(products);
      })
      .catch(() => { /* Town links and Marketplace stay available. */ });
    return () => controller.abort();
  }, [mobile, near]);
  const needCoordinates = Boolean(mobile && area?.zip && rows.some(row => {
    const delivery = row.fulfillment;
    return delivery?.kind === 'shipping' && Boolean(delivery.region?.zip && delivery.region.zip !== area.zip);
  }));
  const coordinates = useDirectoryCoordinates(needCoordinates);
  const cards = useMemo(() => {
    const now = Date.now();
    return chooseScope(rows.flatMap(row => {
      const priority = rankProduct(row, area, coordinates, now);
      if (!priority || failedPhotos.has(row.id)) return [];
      const image = normalizeProductImages(row.images?.length ? row.images : row.image ? [row.image] : [])
        .find(src => !isProductPlaceholder(src) && /^(https:\/\/|\/(?!\/))/i.test(src));
      const price = getBuyerFacingProductPrice(row);
      return image && Number.isFinite(price) && price > 0 ? [{ row, image, price, ...priority }] : [];
    }));
  }, [rows, area, coordinates, failedPhotos]);

  if (!mobile) return null;

  return <div ref={sentinel} className="min-h-px min-w-0">
    {cards.length > 0 && <section className="mt-3" aria-labelledby="town-product-rail-heading">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 id="town-product-rail-heading" className="text-base font-bold">{scopeTitles[cards[0].scope]}</h2>
        {cards.length > 2 && <span className="text-xs text-slate-600">Swipe to browse</span>}
      </div>
      <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2"
        role="region" aria-labelledby="town-product-rail-heading" tabIndex={0}>
        {cards.map(({ row, image, price, label }) =>
          <Link key={row.id}
            className="w-36 shrink-0 snap-start overflow-hidden rounded-xl border border-amber-200 bg-white"
            to={withDirectoryLocation('/product/' + encodeURIComponent(row.id), area)}>
            <img className="h-24 w-full bg-white object-contain" alt="" src={image}
              loading="lazy" decoding="async" onError={() => setFailedPhotos(previous => new Set(previous).add(row.id))} />
            <div className="space-y-0.5 p-2">
              <h3 className="line-clamp-2 text-sm font-semibold">{row.title}</h3>
              <p className="text-sm font-bold">{formatMoneyDisplay(price)}</p>
              <p className="text-xs text-slate-600">{label}</p>
            </div>
          </Link>)}
      </div>
      <Link className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline" to={marketplacePath}>View full marketplace</Link>
    </section>}
  </div>;
}
