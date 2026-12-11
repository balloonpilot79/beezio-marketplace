import DiscoveryHeader from '../components/DiscoveryHeader';
import { DIGITAL_COMMERCE_ENABLED } from '../../shared/digitalCommerce';
import LocalTaggedDeals from '../components/LocalTaggedDeals';
import { useDirectoryCoordinates } from '../hooks/useDirectoryCoordinates';
import { directoryPriority, withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { matchesOfferArea, offerFulfillment, type OfferFulfillment } from '../../shared/marketplaceOffers';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { matchesMarketplaceSearch } from '../utils/marketplaceSearch';
import { shoppingCategory } from "../utils/shoppingCategory";
import { matchesMerchandiseFilter, MERCHANDISE_TYPES } from '../../shared/vendorListing';
import { isPublicMarketplaceProduct } from '../../shared/publicProductVisibility';
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, Grid, List, Search, SlidersHorizontal } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import MarketplaceShelf from '../components/MarketplaceShelf';
import '../styles/marketplace.css';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { getBusinessAccountRoles } from '../utils/accountRoles';
import { extractUsStateFromLocation } from '../utils/locationMatching';
import { isNewListing, orderDiscoveryProducts, shuffleCatalog } from '../utils/catalogRotation';
import { useCatalogVisit } from '../hooks/useCatalogVisit';
import { fetchMarketplaceCatalog } from '../utils/marketplaceCatalog';
import { allowsProductDistribution, type ProductDistributionScope } from '../../shared/marketplaceDistribution';
import { isTownRetailProduct } from '../utils/townDirectory';
import { getBuyerFacingProductPrice } from '../utils/buyerPrice';

interface ProductProfile {
  full_name?: string;
  location?: string;
}

interface MarketplaceProduct {
  id: string;
  fulfillment?: OfferFulfillment;
  distribution_scope?: ProductDistributionScope | null;
  pickup_mode?: string | null;
  business_location?: DirectoryLocation;
  local_seller_type?: 'individual' | 'business' | null;
  title: string;
  description?: string;
  price: number;
  buyerFacingPrice: number;
  calculated_customer_price?: number | null;
  seller_ask?: number | null;
  seller_amount?: number | null;
  seller_ask_price?: number | null;
  is_digital?: boolean | null;
  category?: string;
  category_id?: string | null;
  category_slug?: string | null;
  category_parent_id?: string | null;
  images?: string[];
  commission_rate?: number;
  affiliate_commission_rate?: number;
  commission_type?: 'percentage' | 'flat_rate';
  flat_commission_amount?: number;
  affiliate_commission_type?: 'percent' | 'flat';
  affiliate_commission_value?: number;
  affiliate_payout_amount?: number;
  seller_id?: string;
  item_condition?: string | null;
  merchandise_types?: string[] | null;
  status?: string;
  is_promotable?: boolean | null;
  profiles?: ProductProfile | null;
  storefront_slug?: string | null;
  track_inventory?: boolean;
  stock_quantity?: number | null;
  total_inventory?: number | null;
  in_stock?: boolean;
  average_rating?: number;
  review_count?: number;
  created_at?: string;
}

type SortOption = 'featured' | 'price-low' | 'price-high' | 'commission-high' | 'commission-low' | 'popular' | 'newest';

type BrowseFilters = {
  viewMode: 'grid' | 'list';
  searchTerm: string;
  merchandiseFilter: string;
  selectedCategory: string;
  sortBy: SortOption;
};
const filtersByVisit = new WeakMap<object, BrowseFilters>();

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parent_id?: string | null;
};

const PAGE_SIZE = 160;
const MARKETPLACE_FETCH_TIMEOUT_MS = 12000;
const MARKETPLACE_SELECT_FIELDS =
  'id,title,item_condition,merchandise_types,direct_marketplace_listing,affiliate_enabled,description,price,calculated_customer_price,shipping_price,shipping_cost,source_platform,source,is_digital,category,category_id,images,seller_id,created_at,is_active,is_promotable,status,pickup_mode,pickup_state,pickup_zip,local_listing_city,distribution_scope';

const CATEGORY_KEYWORDS: Array<{ category: string; keywords: string[] }> = [
  { category: 'Electronics', keywords: ['microphone', 'usb', 'keyboard', 'speaker', 'charger', 'camera', 'phone', 'tablet', 'laptop', 'tech', 'wireless', 'led', 'headphone'] },
  { category: 'Pet Supplies', keywords: ['dog', 'cat', 'pet', 'kitty', 'kennel', 'grooming', 'litter', 'puppy', 'leash'] },
  { category: 'Home & Garden', keywords: ['garden', 'house', 'porch', 'lamp', 'outdoor', 'kitchen', 'bedding', 'furniture', 'home', 'decor'] },
  { category: 'Sports & Outdoors', keywords: ['camp', 'hiking', 'bike', 'bicycle', 'outdoor', 'travel', 'fitness', 'sports', 'tent'] },
  { category: 'Beauty & Personal Care', keywords: ['beauty', 'makeup', 'skincare', 'hair', 'cosmetic', 'lotion'] },
  { category: 'Fragrance & Candles', keywords: ['fragrance', 'perfume', 'cologne', 'scent', 'candle', 'wax melt', 'aromatherapy'] },
  { category: 'Equestrian & Horse Supplies', keywords: ['horse', 'equestrian', 'tack', 'saddle', 'bridle', 'halter', 'stable', 'grooming brush'] },
  { category: 'Clothing', keywords: ['shirt', 'hoodie', 'jacket', 'fashion', 'dress', 'shoe', 'hat', 'pants', 'bag'] },
  { category: 'Toys & Games', keywords: ['toy', 'game', 'kids', 'puzzle', 'play'] },
  { category: 'Automotive', keywords: ['car', 'auto', 'vehicle', 'truck', 'tire'] },
];

const isMarketplaceVisible = isPublicMarketplaceProduct;
const marketplaceCategory = (value: string | null | undefined) => {
  const category = slugify(value || '');
  return category === 'all' || (!DIGITAL_COMMERCE_ENABLED && ['digital-products', 'digital-downloads', 'digital-world'].includes(category)) || !category ? 'All' : category;
};

const slugify = (value: string) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/['"]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const getCommissionScore = (product: MarketplaceProduct) => {
  const rawType = String(product.affiliate_commission_type || product.commission_type || 'percentage').toLowerCase();
  if (rawType === 'flat' || rawType === 'flat_rate') {
    return Number(product.affiliate_payout_amount ?? product.affiliate_commission_value ?? product.flat_commission_amount ?? 0);
  }
  return Number(product.affiliate_commission_value ?? product.commission_rate ?? product.affiliate_commission_rate ?? 0);
};

const isDigitalMarketplaceProduct = (product: MarketplaceProduct) => {
  if (product.is_digital === true) return true;
  const categorySignals = [
    product.category,
    product.category_slug,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return (
    categorySignals.includes('digital') ||
    categorySignals.includes('download') ||
    categorySignals.includes('ebook') ||
    categorySignals.includes('software') ||
    categorySignals.includes('course')
  );
};

const normalizeMarketplaceRows = (rows: any[]) =>
  (rows || [])
    .filter((row) => isMarketplaceVisible(row))
    .map((row) => {
      const buyerFacingPrice = getBuyerFacingProductPrice(row);
      return {
        ...row,
        buyerFacingPrice,
        average_rating: row.verified_average_rating ?? 0,
        review_count: row.verified_review_count ?? 0,
      } as MarketplaceProduct;
    });

const fetchMarketplaceRows = async (signal: AbortSignal, affiliate: boolean) => {
  try {
    if (affiliate) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) return await fetchMarketplaceCatalog(signal, 'affiliate-shopping', data.session.access_token);
    }
    return await fetchMarketplaceCatalog(signal, 'shopping');
  } catch (error) {
    if (signal.aborted) throw error;
    // Keep the existing public/RLS fallback, but don't truncate it to one page.
    const rows: any[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error: queryError } = await supabase
        .from('buyer_products')
        .select(MARKETPLACE_SELECT_FIELDS)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1)
        .abortSignal(signal);
      if (queryError) throw queryError;
      rows.push(...(data || []).map((row: any) => row.local_listing_city ? {
        ...row, local_seller_type: 'individual', fulfillment: offerFulfillment(row, null),
      } : row));
      if (!data || data.length < PAGE_SIZE) return rows;
    }
  }
};

const resolveDerivedCategory = (product: MarketplaceProduct, categoryById: Map<string, CategoryRow>) => {
  if (DIGITAL_COMMERCE_ENABLED && isDigitalMarketplaceProduct(product)) return 'Digital Products';
  const linkedCategory = product.category_id ? categoryById.get(product.category_id) : null;
  const parentCategory = linkedCategory?.parent_id ? categoryById.get(linkedCategory.parent_id) : null;
  const explicit = String(parentCategory?.name || linkedCategory?.name || product.category || '').trim();
  const shopping = shoppingCategory(product.title || '', explicit);
  if (shopping) return shopping;

  const haystack = `${product.title || ''} ${product.description || ''}`.toLowerCase();
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((keyword) => haystack.includes(keyword))) {
      return entry.category;
    }
  }

  return 'Other';
};

const PHONE_CATALOG = '(max-width: 639px)';
const PHONE_BATCH_SIZE = 24;
const phoneCountsByVisit = new WeakMap<object, { key: string; count: number }>();
function subscribeToPhoneCatalog(change: () => void) {
  const query = window.matchMedia?.(PHONE_CATALOG);
  query?.addEventListener?.('change', change);
  return () => query?.removeEventListener?.('change', change);
}
const phoneCatalogSnapshot = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(PHONE_CATALOG).matches);
const desktopCatalogSnapshot = () => false;

const MarketplacePageDual: React.FC = () => {
  const { user, profile, currentRole, userRoles } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { area } = useResolvedShoppingArea(searchParams, user ? profile : null);
  const requestedScope = searchParams.get('area');
  const scope = requestedScope === 'local' || requestedScope === 'state' ? requestedScope : 'nationwide';
  const townShop = scope === 'local' && searchParams.get('town_shop') === '1';
  const sellerType = scope === 'nationwide' || townShop ? '' : searchParams.get('seller_type') || '';
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const { visit, root, restored } = useCatalogVisit(!loading);
  const savedFilters = filtersByVisit.get(visit);
  const [viewMode, setViewMode] = useState<BrowseFilters['viewMode']>(savedFilters?.viewMode || 'grid');
  const [searchTerm, setSearchTerm] = useState(savedFilters?.searchTerm ?? searchParams.get('q') ?? '');
  const [merchandiseFilter, setMerchandiseFilter] = useState(savedFilters?.merchandiseFilter || '');
  const [selectedCategory, setSelectedCategory] = useState(marketplaceCategory(savedFilters?.selectedCategory || searchParams.get('category')));
  const [sortBy, setSortBy] = useState<SortOption>(savedFilters?.sortBy || (searchParams.get('sort') === 'newest' ? 'newest' : 'featured'));
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryRows, setCategoryRows] = useState<CategoryRow[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const appliedSearch = useRef(restored ? location.search : null);

  useEffect(() => {
    filtersByVisit.set(visit, { viewMode, searchTerm, merchandiseFilter, selectedCategory, sortBy });
  }, [visit, viewMode, searchTerm, merchandiseFilter, selectedCategory, sortBy]);

  const businessRoles = getBusinessAccountRoles(userRoles, profile?.primary_role, profile?.role, currentRole);
  const canUseBusinessView = Boolean(user?.id) && businessRoles.includes('affiliate');
  // Shopper pricing is the default, including for users with affiliate access.
  const businessView = canUseBusinessView && searchParams.get('view') === 'business';
  const isAffiliateViewer = businessView && businessRoles.includes('affiliate');
  const affiliateRef = isAffiliateViewer ? (profile?.id || user?.id || null) : null;
  const affiliateUid = isAffiliateViewer ? (user?.id || affiliateRef) : null;

  const selectBusinessView = (selected: boolean) => {
    const nextParams = new URLSearchParams(searchParams);
    if (selected) nextParams.set('view', 'business');
    else nextParams.set('view', 'buyer');
    setSearchParams(nextParams);
    setSortBy('featured');
  };
  const viewerState = useMemo(() => extractUsStateFromLocation((profile as any)?.location || ''), [profile]);

  useEffect(() => {
    try {
      sessionStorage.setItem('beezio:lastMarketplaceUrl', `${location.pathname}${location.search}`);
    } catch {
      // ignore
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => {
      controller.abort(new DOMException('Marketplace request timed out', 'AbortError'));
    }, MARKETPLACE_FETCH_TIMEOUT_MS);

    const fetchProducts = async () => {
      setLoading(true);
      setError(null);
      try {
        const rows = await fetchMarketplaceRows(controller.signal, businessView);
        if (!isMounted) return;
        const normalizedRows = normalizeMarketplaceRows(rows as any[]);
        setProducts(normalizedRows);
      } catch (error) {
        console.warn('MarketplacePageDual: failed to load products', error);
        if (isMounted) {
          setProducts([]);
          setError(
            error instanceof DOMException && error.name === 'AbortError'
              ? 'Marketplace took too long to load. Please try again.'
              : 'Unable to load marketplace products right now. Please try again.'
          );
        }
      }
    };

    const fetchCategories = async () => {
      try {
        const { data, error } = await supabase
          .from('categories')
          .select('id,name,slug,parent_id')
          .eq('is_active', true)
          .order('name', { ascending: true })
          .abortSignal(controller.signal);
        if (!error && Array.isArray(data) && isMounted) {
          setCategoryRows(data as CategoryRow[]);
        }
      } catch {
        // non-fatal
      }
    };

    void Promise.all([fetchProducts(), fetchCategories()]).then(() => {
      window.clearTimeout(timeoutId);
      if (isMounted) setLoading(false);
    });

    return () => {
      isMounted = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [refreshKey, businessView]);

  const categoryById = useMemo(() => new Map(categoryRows.map((row) => [row.id, row])), [categoryRows]);

  const productsWithCategory = useMemo(
    () =>
      products.map((product) => ({
        ...product,
        derivedCategory: resolveDerivedCategory(product, categoryById),
      })),
    [products, categoryById]
  );

  const localCoordinates = useDirectoryCoordinates(Boolean(area?.zip && scope === 'local'));
  const scopedProducts = useMemo(() => productsWithCategory.filter(product => {
    if (sellerType && product.local_seller_type !== sellerType) return false;
    const offer = product.fulfillment;
    const pickupOnly = product.pickup_mode === 'pickup' || offer?.kind === 'pickup' || offer?.kind === 'restaurant';
    const origin = product.business_location || (offer && ('region' in offer ? offer.region : { city: offer.city, state: offer.state, zip: offer.zipCodes[0] }));
    if (!allowsProductDistribution(product.distribution_scope, origin, area, scope, pickupOnly)) return false;
    if (townShop) return isTownRetailProduct(product, area);
    if (scope === 'nationwide') {
      return product.pickup_mode !== 'pickup' && (!offer || ['shipping', 'digital', 'both'].includes(offer.kind));
    }
    if (!offer || !area) return false;
    if (offer.kind === 'pickup' || offer.kind === 'restaurant') {
      return scope === 'local' && matchesOfferArea(offer, area, 'local');
    }
    if (product.distribution_scope && (offer.kind === 'shipping' || offer.kind === 'both')) return true;
    if (matchesOfferArea(offer, area, scope)) return true;
    if (scope !== 'local' || offer.kind === 'service') return false;
    const region = 'region' in offer ? offer.region :
      { city: offer.city, state: offer.state || '', zip: offer.zipCodes[0] };
    return Boolean(region && directoryPriority(region, area, localCoordinates).rank <= 1);
  }), [area, localCoordinates, productsWithCategory, scope, sellerType, townShop]);

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    scopedProducts.forEach((product) => {
      const category = String((product as any).derivedCategory || '').trim();
      if (!category || (!DIGITAL_COMMERCE_ENABLED && marketplaceCategory(category) === 'All')) return;
      counts.set(category, (counts.get(category) || 0) + 1);
    });

    return Array.from(counts.entries())
      .sort(([first, firstCount], [second, secondCount]) => secondCount - firstCount || first.localeCompare(second))
      .map(([label, count]) => ({ label, value: slugify(label), count }));
  }, [scopedProducts]);

  const merchandiseOptions = useMemo(
    () => ['New', 'Used', ...MERCHANDISE_TYPES].filter(
      (filter) => filter === merchandiseFilter || products.some((product) => matchesMerchandiseFilter(product, filter)),
    ),
    [merchandiseFilter, products],
  );
  const categoryLabelBySlug = useMemo(
    () => new Map(categoryOptions.map((option) => [option.value, option.label])),
    [categoryOptions]
  );

  useEffect(() => {
    if (loading || appliedSearch.current === location.search) return;
    appliedSearch.current = location.search;
    const params = new URLSearchParams(location.search);
    setSearchTerm(params.get('q') || '');
    setSortBy(params.get('sort') === 'newest' ? 'newest' : 'featured');
    setSelectedCategory(marketplaceCategory(params.get('category')));
  }, [loading, location.search]);

  const filteredProducts = useMemo(() => {
    let filtered = scopedProducts.filter((product) => matchesMerchandiseFilter(product, merchandiseFilter));

    if (searchTerm.trim()) {
      filtered = filtered.filter((product) => matchesMarketplaceSearch(product, searchTerm));
    }

    if (selectedCategory !== 'All') {
      filtered = filtered.filter((product) => slugify((product as any).derivedCategory || '') === selectedCategory);
    }

    if (sortBy === 'featured') return orderDiscoveryProducts(filtered, visit, 'visit');

    filtered.sort((a, b) => {
      const aLocal = viewerState && extractUsStateFromLocation(a.profiles?.location || '') === viewerState ? 1 : 0;
      const bLocal = viewerState && extractUsStateFromLocation(b.profiles?.location || '') === viewerState ? 1 : 0;
      if (aLocal !== bLocal) {
        return bLocal - aLocal;
      }
      switch (sortBy) {
        case 'price-low':
          return a.buyerFacingPrice - b.buyerFacingPrice;
        case 'price-high':
          return b.buyerFacingPrice - a.buyerFacingPrice;
        case 'commission-high':
          return businessView ? getCommissionScore(b) - getCommissionScore(a) : 0;
        case 'commission-low':
          return businessView ? getCommissionScore(a) - getCommissionScore(b) : 0;
        case 'newest':
          return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        case 'popular':
          return (b.review_count || 0) - (a.review_count || 0);
        default:
          return a.title.localeCompare(b.title);
      }
    });

    return filtered;
  }, [scopedProducts, searchTerm, selectedCategory, sortBy, viewerState, visit, merchandiseFilter, businessView]);

  const shelfRows = useMemo(() => {
    const buckets = new Map<string, MarketplaceProduct[]>();
    filteredProducts.forEach((product) => {
      const category = String((product as any).derivedCategory || '').trim();
      if (!category || (!DIGITAL_COMMERCE_ENABLED && marketplaceCategory(category) === 'All')) return;
      if (!buckets.has(category)) buckets.set(category, []);
      buckets.get(category)!.push(product);
    });

    const shelves = Array.from(buckets.entries())
      .map(([category, rows]) => ({
        category,
        slug: slugify(category),
        products: orderDiscoveryProducts(rows, visit, 'visit').slice(0, 12),
        total: rows.length,
      }))
      .filter((row) => row.products.length > 0)
      .sort((a, b) => a.category.localeCompare(b.category));
    return shuffleCatalog(shelves.map((row) => ({ ...row, id: row.slug })), visit.seed);
  }, [filteredProducts, visit]);

  const newItemsProducts = useMemo(
    () =>
      orderDiscoveryProducts(scopedProducts.filter((product) => isNewListing(product, visit.now)), visit, 'visit').slice(0, 12),
    [scopedProducts, visit]
  );

  const needsPromotingProducts = useMemo(
    () => orderDiscoveryProducts(
      scopedProducts.filter((product) => product.is_promotable !== false),
      visit,
      'visit',
    ).slice(0, 12),
    [scopedProducts, visit]
  );

  const selectedCategoryLabel = selectedCategory === 'All'
    ? 'All Products'
    : categoryLabelBySlug.get(selectedCategory) || selectedCategory;

  const onPhone = useSyncExternalStore(subscribeToPhoneCatalog, phoneCatalogSnapshot, desktopCatalogSnapshot);
  const phoneShopper = onPhone && !businessView;
  const resultKey = JSON.stringify([scope, townShop, area?.city, area?.state, sellerType, searchTerm, merchandiseFilter, selectedCategory, sortBy]);
  const [phoneLimit, setPhoneLimit] = useState(() => phoneCountsByVisit.get(visit));
  const currentLimit = phoneLimit?.key === resultKey ? phoneLimit.count : PHONE_BATCH_SIZE;
  const renderedProducts = phoneShopper ? filteredProducts.slice(0, currentLimit) : filteredProducts;
  const productResults = useRef<HTMLDivElement>(null);

  function showMoreProducts() {
    const next = { key: resultKey, count: currentLimit + PHONE_BATCH_SIZE };
    phoneCountsByVisit.set(visit, next);
    setPhoneLimit(next);
    requestAnimationFrame(() => {
      const nextCard = productResults.current?.querySelectorAll<HTMLElement>('[data-discovery-product]')[currentLimit];
      nextCard?.querySelector<HTMLElement>('a')?.focus();
    });
  }

  const showShelves = !phoneShopper && !townShop && !merchandiseFilter && selectedCategory === 'All' && !searchTerm.trim() && sortBy === 'featured';

  const moreShoppingLinks = <>
            <Link to={withDirectoryLocation('/stores', area)}>Beezio stores</Link>
            <Link to={withDirectoryLocation('/real-estate', area)}>Real Estate</Link>
            <Link to={withDirectoryLocation('/vehicles', area)}>Dealerships</Link>
            {townShop && <><Link to={withDirectoryLocation('/deals', area)}>Direct Deals</Link><Link to="/marketplace?area=nationwide">Shop nationwide</Link></>}
  </>;

  return (
    <div className={`bz-public marketplace-page discovery-page min-h-screen${phoneShopper ? ' marketplace-phone-shopper' : ''}`} ref={root}>
      <DiscoveryHeader area={area} showSearch={false} showArea />
      <section className="discovery-hero discovery-market-hero">
        <div className="mx-auto max-w-7xl">
          <h1>Marketplace</h1>
          <p className="marketplace-intro mt-3 max-w-3xl text-sm leading-6 text-slate-600 sm:text-base">
            {townShop ? 'Shop products from local businesses and visit their Beezio storefronts.' :
              'Shop local finds or browse nationwide.'}
          </p>
          <nav className="marketplace-secondary-links mt-3 flex flex-wrap gap-4 text-sm font-semibold underline underline-offset-4">
            {moreShoppingLinks}
          </nav>
          <div className="marketplace-scope-row mt-4 flex flex-wrap items-end gap-3">
            <nav aria-label="Shop by area" className="discovery-market-scopes">
              {([['local', 'Local'], ['state', 'Statewide'], ['nationwide', 'Nationwide']] as const).map(([value, label]) =>
                <button key={value} type="button" aria-pressed={scope === value}
                  className={'discovery-button ' + (scope === value ? 'discovery-gold' : '')}
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.set('area', value);
                    next.delete('seller_type');
                    if (value !== 'local') next.delete('town_shop');
                    setSearchParams(next);
                  }}>{label}</button>)}
            </nav>
            {scope !== 'nationwide' && !townShop && <label className="grid gap-1 text-sm font-semibold">Seller type
              <select className="min-h-11 rounded-lg border bg-white px-3" value={sellerType} onChange={event => {
                setSearchParams(previous => {
                  const next = new URLSearchParams(previous);
                  if (event.target.value) next.set('seller_type', event.target.value);
                  else next.delete('seller_type');
                  return next;
                });
              }}>
                <option value="">All local listings</option>
                <option value="individual">Local sellers</option>
                <option value="business">Local businesses</option>
              </select>
            </label>}
            {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' &&
              <Link to="/sell-local" className="min-h-11 py-3 text-sm font-semibold underline">Sell an item locally</Link>}
          </div>
          {canUseBusinessView && (
            <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Marketplace view">
              <button type="button" className="rounded-lg border px-3 py-2 aria-pressed:bg-slate-900 aria-pressed:text-white" aria-pressed={!businessView} onClick={() => selectBusinessView(false)}>
                Shop
              </button>
              <button type="button" className="rounded-lg border px-3 py-2 aria-pressed:bg-slate-900 aria-pressed:text-white" aria-pressed={businessView} onClick={() => selectBusinessView(true)}>
                Business tools
              </button>
              {businessView && <Link to="/affiliate/products" className="font-semibold text-[#0f6cbf] hover:underline">Open Affiliate Marketplace</Link>}
            </div>
          )}
        </div>
      </section>
      <section id="categories" className="discovery-market-catalog scroll-mt-12 border-b border-slate-200 bg-white md:sticky md:top-0 md:z-20">
        <div className="mx-auto max-w-7xl px-3 py-3 sm:px-6 sm:py-5 lg:px-8">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 sm:left-4 sm:h-5 sm:w-5" />
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                aria-label="Search marketplace products"
                type="search"
                placeholder="Search marketplace products"
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-base focus:outline-none focus:ring-2 focus:ring-[#ffcb05] sm:py-3 sm:pl-12 sm:pr-4"
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:flex sm:flex-wrap sm:gap-3">
              <select
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as SortOption)}
                aria-label="Sort products"
                className="marketplace-sort min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm sm:px-4 sm:py-3"
              >
                <option value="featured">Discover</option>
                <option value="popular">Most Popular</option>
                <option value="newest">Newest</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                {businessView && <option value="commission-high">Commission: High to Low</option>}
                {businessView && <option value="commission-low">Commission: Low to High</option>}
              </select>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((value) => !value)}
                className="marketplace-open-filters inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 md:hidden"
                aria-expanded={mobileFiltersOpen}
                aria-controls="marketplace-mobile-filters"
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filters
              </button>
              <div className="marketplace-view-toggle flex justify-self-end rounded-2xl bg-slate-100 p-1">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`rounded-2xl p-2 transition ${viewMode === 'grid' ? 'bg-white shadow' : 'text-slate-500'}`}
                  aria-label="Grid view" aria-pressed={viewMode === 'grid'}
                >
                  <Grid className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`rounded-2xl p-2 transition ${viewMode === 'list' ? 'bg-white shadow' : 'text-slate-500'}`}
                  aria-label="List view" aria-pressed={viewMode === 'list'}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="marketplace-mini-count mt-2 flex items-center justify-between gap-3 text-xs text-slate-500 md:hidden">
            <span>
              {selectedCategory === 'All' ? 'All products' : selectedCategoryLabel}
            </span>
            <span>{filteredProducts.length} items</span>
          </div>

          <label className="marketplace-quick-category mt-3 block md:hidden">
            <span className="sr-only">Shop by category</span>
            <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900">
              <option value="All">All categories</option>
              {categoryOptions.map((option) => <option key={option.value} value={option.value}>{option.label} ({option.count})</option>)}
            </select>
          </label>

          {merchandiseOptions.length > 0 && <label className="marketplace-desktop-merchandise mt-2 grid gap-1 text-sm font-semibold">
            Merchandise
            <select className="min-h-11 rounded-xl border px-3" value={merchandiseFilter}
              onChange={(event) => setMerchandiseFilter(event.target.value)}>
              <option value="">All merchandise</option>
              {merchandiseOptions.map((filter) => <option key={filter}>{filter}</option>)}
            </select>
          </label>}
          {mobileFiltersOpen && (
            <div id="marketplace-mobile-filters" className="mt-3 space-y-3 rounded-3xl border border-slate-200 bg-slate-50 p-3 md:hidden">
              <div>
                <label htmlFor="marketplace-mobile-category" className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Category
                </label>
                <select
                  id="marketplace-mobile-category"
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#ffcb05]"
                >
                  <option value="All">All Products</option>
                  {categoryOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} ({option.count})
                    </option>
                  ))}
                </select>
              </div>

              {phoneShopper && merchandiseOptions.length > 0 && <label className="grid gap-1 text-sm font-semibold">
                Merchandise
                <select className="min-h-11 rounded-xl border bg-white px-3 text-base" value={merchandiseFilter}
                  onChange={(event) => setMerchandiseFilter(event.target.value)}>
                  <option value="">All merchandise</option>
                  {merchandiseOptions.map((filter) => <option key={filter}>{filter}</option>)}
                </select>
              </label>}
              <div className="flex gap-2 overflow-x-auto pb-1">
                <button
                  onClick={() => {
                    setSortBy('newest');
                    setMobileFiltersOpen(false);
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition ${sortBy === 'newest' ? 'border-[#131921] bg-[#131921] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'}`}
                >
                  New Items
                </button>
                <button
                  onClick={() => {
                    setSortBy('price-high');
                    setMobileFiltersOpen(false);
                  }}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition ${sortBy === 'price-high' ? 'border-[#131921] bg-[#131921] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'}`}
                >
                  High Price
                </button>
                {businessView && (
                  <button
                    onClick={() => {
                      setSortBy('commission-high');
                      setMobileFiltersOpen(false);
                    }}
                    className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition ${sortBy === 'commission-high' ? 'border-[#131921] bg-[#131921] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'}`}
                  >
                    Top Commission
                  </button>
                )}
              </div>
              {phoneShopper && <nav aria-label="More ways to shop" className="marketplace-phone-more-links flex flex-wrap">
                {moreShoppingLinks}
              </nav>}
            </div>
          )}

          <div className="mt-3 hidden gap-3 overflow-x-auto pb-1 md:flex">
            <button
              onClick={() => setSelectedCategory('All')}
              className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition ${
                selectedCategory === 'All'
                  ? 'border-[#131921] bg-[#131921] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'
              }`}
            >
              All Products
            </button>
            {categoryOptions.map((option) => (
              <button
                key={option.value}
                onClick={() => setSelectedCategory(option.value)}
                className={`whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition ${
                  selectedCategory === option.value
                    ? 'border-[#131921] bg-[#131921] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'
                }`}
              >
                {option.label} ({option.count})
              </button>
            ))}
          </div>

          <div className="mt-3 hidden gap-2 overflow-x-auto pb-1 md:mt-4 md:flex md:flex-wrap md:items-center">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">Quick Filters</span>
            <button
              onClick={() => setSortBy('newest')}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${sortBy === 'newest' ? 'border-[#131921] bg-[#131921] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'}`}
            >
              New Items
            </button>
            <button
              onClick={() => setSortBy('price-high')}
              className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${sortBy === 'price-high' ? 'border-[#131921] bg-[#131921] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'}`}
            >
              High Price
            </button>
            {businessView && (
              <button
                onClick={() => setSortBy('commission-high')}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${sortBy === 'commission-high' ? 'border-[#131921] bg-[#131921] text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-[#ffcb05] hover:text-[#131921]'}`}
              >
                Top Commission
              </button>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Marketplace products" className="marketplace-results mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-8 lg:px-8">
        <div className="marketplace-result-count mb-4 flex flex-col gap-2 text-sm text-slate-600 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {loading ? 'Loading products…' : error ? 'Products could not be loaded.' : <>Showing <strong>{filteredProducts.length}</strong> products
            {selectedCategory !== 'All' && ` in ${selectedCategoryLabel}`}</>}
          </span>
        </div>

        {townShop && area?.city && !searchTerm.trim() && selectedCategory === 'All' && <LocalTaggedDeals location={area} tag="retail" />}
        {scope === 'nationwide' && viewerState && sortBy !== 'featured' && (
          <div className="mb-4 rounded-3xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 sm:mb-6 sm:px-5 sm:py-4">
            Local marketplace mode is active for <strong>{viewerState}</strong>. Sellers in your area are shown first when location data is available, so traffic stays more relevant.
          </div>
        )}

        {loading && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, index) => (
              <div key={index} className="marketplace-loading-card h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="mb-6 rounded-3xl border border-red-200 bg-white p-8 text-center">
            <h3 className="mb-3 text-xl font-semibold text-slate-900">Marketplace unavailable right now.</h3>
            <p className="mb-6 text-slate-600">{error}</p>
            <button
              onClick={() => setRefreshKey((value) => value + 1)}
              className="rounded-full bg-[#131921] px-6 py-3 font-semibold text-white transition hover:bg-[#0f1720]"
            >
              Retry marketplace
            </button>
          </div>
        )}

        {!loading && !error && filteredProducts.length === 0 && (
          <div className="marketplace-empty rounded-3xl border border-dashed border-amber-300 bg-white p-12 text-center">
            <h3 className="mb-3 text-xl font-semibold text-slate-900">{townShop && !searchTerm.trim() && selectedCategory === 'All' ? area?.city ? `No local retail products in ${area.city} yet.` : 'Choose a town to shop local.' : 'No products found.'}</h3>
            {townShop && !searchTerm.trim() && selectedCategory === 'All' && !merchandiseFilter
              ? <Link to="/marketplace?area=nationwide" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#ffcb05] px-4 font-semibold text-slate-900">Shop nationwide</Link>
              : <><p className="mb-4 text-slate-600">Try clearing your search or switching categories.</p>
            <button
              onClick={() => {
                setSearchTerm('');
                setMerchandiseFilter('');
                setSelectedCategory('All');
                setSortBy('featured');
              }}
              className="rounded-full bg-[#ffcb05] px-6 py-3 font-semibold text-[#131921] transition hover:bg-[#f0b400]"
            >
              Reset filters
            </button></>}
          </div>
        )}

        {!loading && filteredProducts.length > 0 && showShelves && (
          <div className="space-y-5 sm:space-y-8">
            {newItemsProducts.length > 0 && (
              <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 sm:text-2xl">New Items</h2>
                    <p className="text-sm text-slate-500">Listed in the last 48 hours</p>
                  </div>
                  <button
                    onClick={() => {
                      setSortBy('newest');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:border-[#ffcb05] hover:bg-amber-50"
                  >
                    View newest
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
                <MarketplaceShelf label="New Items">
                    {newItemsProducts.map((product) => (
                      <ProductCard
                        key={`new-${product.id}`}
                        product={product as any}
                        viewMode="grid"
                        businessView={businessView}
                        affiliateRef={affiliateRef}
                        affiliateUid={affiliateUid}
                        compact
                      />
                    ))}
                </MarketplaceShelf>
              </section>
            )}

            {businessView && needsPromotingProducts.length > 0 && (
              <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 sm:text-2xl">Products That Need Promoting</h2>
                    <p className="text-sm text-slate-500">Explore a rotating selection of products you can promote</p>
                  </div>
                  <button
                    onClick={() => {
                      setSortBy('commission-high');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:border-[#ffcb05] hover:bg-amber-50"
                  >
                    Top commissions
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
                <MarketplaceShelf label="Products That Need Promoting">
                    {needsPromotingProducts.map((product) => (
                      <ProductCard
                        key={`promote-${product.id}`}
                        product={product as any}
                        viewMode="grid"
                        businessView={businessView}
                        affiliateRef={affiliateRef}
                        affiliateUid={affiliateUid}
                        compact
                      />
                    ))}
                </MarketplaceShelf>
              </section>
            )}

            {shelfRows.map((row) => (
              <section key={row.slug} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 sm:text-2xl">{row.category}</h2>
                    <p className="text-sm text-slate-500">{row.total} live products in this category</p>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedCategory(row.slug);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-slate-300 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition hover:border-[#ffcb05] hover:bg-amber-50"
                  >
                    View more
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
                <MarketplaceShelf label={row.category}>
                    {row.products.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product as any}
                        viewMode="grid"
                        businessView={businessView}
                        affiliateRef={affiliateRef}
                        affiliateUid={affiliateUid}
                        compact
                      />
                    ))}
                </MarketplaceShelf>
              </section>
            ))}
          </div>
        )}

        {!loading && filteredProducts.length > 0 && !showShelves && (
          <><div ref={productResults} className={viewMode === 'grid' ? 'marketplace-result-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5' : 'marketplace-result-list space-y-4'}>
            {renderedProducts.map(product => {
              const card = <ProductCard
                key={product.id}
                product={product as any}
                viewMode={viewMode}
                businessView={businessView}
                affiliateRef={affiliateRef}
                affiliateUid={affiliateUid}
                compact={viewMode === 'grid'}
                phoneShopper={phoneShopper}
              />;
              return townShop && product.storefront_slug ? <div key={product.id} className="min-w-0 space-y-2">
                {card}
                <Link className="bz-text-link text-sm" to={withDirectoryLocation('/store/' + encodeURIComponent(product.storefront_slug), area)}>
                  Visit {product.profiles?.full_name || 'storefront'}
                </Link>
              </div> : card;
            })}
          </div>
          {phoneShopper && renderedProducts.length < filteredProducts.length && (
            <div className="mt-4 text-center">
              <button type="button" onClick={showMoreProducts} className="discovery-button discovery-gold">Show more products</button>
              <p className="mt-1 text-sm text-slate-600" role="status">{renderedProducts.length} of {filteredProducts.length} products shown</p>
            </div>
          )}</>
        )}
      </section>
    </div>
  );
};

export default MarketplacePageDual;
