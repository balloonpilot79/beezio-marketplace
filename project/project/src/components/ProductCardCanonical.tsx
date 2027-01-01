import { publicProductStorePath } from '../utils/publicProductStorePath';
import { paymentsAvailable } from '../utils/freeHostingSignup';
import { townCardPhoto } from '../utils/townCardPhoto';
import type { OfferFulfillment } from '../../shared/marketplaceOffers';
import { getCombinedShippingPolicy } from '../../shared/combinedShipping';
import { isShowcaseOnlyProduct } from '../../shared/productListingMode';
import { isPublicAffiliateProduct, isPublicStoreProduct } from '../../shared/publicProductVisibility';
import { shouldOpenProductDetailsBeforePurchase } from '../../shared/productOptionSelection';
import { getProductInventoryLimit } from '../../shared/productInventoryLimit';
import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Award, ExternalLink, Heart, ShoppingCart, Star } from 'lucide-react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useCart } from '../contexts/CartContext';
import { getBuyerFacingProductPrice, getProductShipping } from '../utils/buyerPrice';
import { getFallbackProductImage, normalizeProductImages } from '../utils/imageHelpers';
import { resolveAffiliateCommission, getAffiliateAmount } from '../utils/pricing';
import AddToAffiliateStoreButton from './AddToAffiliateStoreButton';
import AddToSellerStoreButton from './AddToSellerStoreButton';
import { getBusinessAccountRoles } from '../utils/accountRoles';
import ProductShareActions from './ProductShareActions';

export interface CanonicalProductCardProduct {
  id: string;
  title: string;
  price: number;
  images?: string[];
  image?: string;
  description?: string;
  seller_ask?: number;
  seller_amount?: number;
  seller_id?: string;
  pickup_mode?: string | null;
  fulfillment?: OfferFulfillment;
  pickup_state?: string | null;
  local_listing_city?: string | null;
  local_seller_type?: 'individual' | 'business' | null;
  business_page_slug?: string | null;
  storefront_slug?: string | null;
  local_listing_standalone?: boolean;
  shipping_cost?: number | null;
  shipping_price?: number | null;
  shipping_reserve_amount?: number | null;
  source_platform?: string;
  source?: string;
  catalog_preview?: boolean;
  requires_shipping?: boolean;
  stock_quantity?: number;
  total_inventory?: number;
  in_stock?: boolean;
  track_inventory?: boolean;
  is_active?: boolean;
  is_promotable?: boolean;
  status?: string;
  is_digital?: boolean;
  has_variants?: boolean;
  variants?: unknown;
  product_variants?: unknown[] | null;
  category?: string;
  commission_rate?: number;
  affiliate_commission_rate?: number;
  commission_type?: 'percentage' | 'flat_rate';
  flat_commission_amount?: number;
  affiliate_commission_type?: 'percent' | 'flat';
  affiliate_commission_value?: number;
  affiliate_payout_amount?: number;
  affiliate_enabled?: boolean;
  tags?: unknown;
  profiles?: { full_name?: string } | null;
  average_rating?: number;
  review_count?: number;
}

interface Props {
  product: CanonicalProductCardProduct;
  viewMode: 'grid' | 'list';
  affiliateRef?: string | null;
  affiliateUid?: string | null;
  compact?: boolean;
  phoneShopper?: boolean;
  businessView?: boolean;
  photoFirst?: boolean;
  ctaMode?: 'marketplace' | 'storefront';
  forcePurchaseCtas?: boolean;
  promoterBadge?: React.ReactNode;
}

const stop = (event: React.SyntheticEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

const CanonicalProductCard: React.FC<Props> = ({
  product,
  viewMode,
  affiliateRef,
  affiliateUid,
  compact = false,
  phoneShopper = false,
  businessView = false,
  ctaMode = 'marketplace',
  forcePurchaseCtas = false,
  promoterBadge,
  photoFirst = false,
}) => {
  const compactMarketplace = compact && ctaMode === 'marketplace' && viewMode === 'grid';
  const { addToCart } = useCart();
  const { user, profile, currentRole, userRoles } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [imageFailed, setImageFailed] = useState(false);
  const [failedPhotos, setFailedPhotos] = useState<Set<string>>(() => new Set());

  const productUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (affiliateRef) params.set('ref', affiliateRef);
    if (affiliateUid) params.set('uid', affiliateUid);
    if (ctaMode === 'marketplace' && new URLSearchParams(location.search).get('view') === 'buyer') {
      params.set('view', 'buyer');
    }
    const query = params.toString();
    const path = location.pathname;
    let route = `/product/${product.id}`;

    if (ctaMode === 'storefront') {
      const namedStore = path.match(/^\/(store|seller|partner)\/([^/]+)/);
      if (namedStore) {
        route = `/${namedStore[1]}/${namedStore[2]}/product/${product.id}`;
      } else {
        const genericStore = path.match(/^\/([^/]+)(?:\/[^/]+)?$/);
        const reserved = new Set(['marketplace', 'products', 'product', 'dashboard', 'account', 'admin', 'affiliate', 'partner', 'seller', 'store', 'cart', 'checkout', 'search', 'signup', 'login', 'auth']);
        if (genericStore && !reserved.has(genericStore[1])) {
          route = `/${genericStore[1]}/product/${product.id}`;
        }
      }
    }

    return `${route}${query ? `?${query}` : ''}`;
  }, [affiliateRef, affiliateUid, ctaMode, location.pathname, location.search, product.id]);

  const images = useMemo(() => {
    const source = product.images?.length ? product.images : product.image ? [product.image] : [];
    return normalizeProductImages(source);
  }, [product.images, product.image]);
  const eligiblePhoto = photoFirst ? townCardPhoto(...images.filter(url => !failedPhotos.has(url))) : undefined;
  const image = eligiblePhoto || (imageFailed ? getFallbackProductImage(product.id) : (images[0] || getFallbackProductImage(product.id)));

  const buyerPrice = useMemo(() => getBuyerFacingProductPrice(product as any), [product]);
  const commission = useMemo(() => resolveAffiliateCommission(product as any), [product]);
  const affiliateAmount = useMemo(() => {
    const ask = Number(product.seller_ask ?? product.seller_amount ?? buyerPrice);
    return getAffiliateAmount(ask, commission.type, commission.value);
  }, [buyerPrice, commission.type, commission.value, product.seller_amount, product.seller_ask]);

  const businessRoles = getBusinessAccountRoles(userRoles, profile?.primary_role, profile?.role, currentRole);
  const canAffiliate = businessRoles.includes('affiliate') && isPublicAffiliateProduct(product);
  const canSeller = businessRoles.includes('seller');
  const showBusinessOptions = Boolean(user?.id) && businessView && ctaMode !== 'storefront' && businessRoles.length > 0;
  const showStoreTools = showBusinessOptions && (canAffiliate || canSeller);
  const affiliateEarnings = showBusinessOptions && isPublicAffiliateProduct(product) && affiliateAmount > 0 ? (
    <div className="marketplace-earnings mt-3 inline-flex items-center gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">
      <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Earn ${affiliateAmount.toFixed(2)} per sale</span>
    </div>
  ) : null;
  const productNavigationState = {
    from: `${location.pathname}${location.search}`,
    fromDiscovery: ['/marketplace', '/products'].includes(location.pathname.replace(/\/$/, '')),
  };
  const showcaseOnly = isShowcaseOnlyProduct(product);
  const purchaseVisible = paymentsAvailable && !showcaseOnly && (forcePurchaseCtas || ctaMode === 'storefront' || product.is_active === true || product.is_promotable === true || String(product.status || '').toLowerCase() === 'active');
  const hasVariants = Boolean(product.has_variants) || (Array.isArray(product.product_variants) && product.product_variants.length > 0) || (Array.isArray(product.variants) && product.variants.length > 0);
  const requiresProductDetails = shouldOpenProductDetailsBeforePurchase(product);
  const shippingCost = getProductShipping(product);
  const shippingSource = (product.source_platform || product.source || '').toLowerCase();
  const knownShipping = (product.shipping_reserve_amount ?? product.shipping_price ?? product.shipping_cost) != null;
  let deliveryLabel = 'See shipping details';
  if (product.catalog_preview) {
    deliveryLabel = 'Coming soon';
  } else if (product.pickup_mode === 'pickup' || product.fulfillment?.kind === 'pickup' || product.fulfillment?.kind === 'restaurant') {
    deliveryLabel = 'Local pickup only';
  } else if (product.is_digital) {
    deliveryLabel = 'Digital download';
  } else if (requiresProductDetails && ['cj', 'supplyline_plus'].includes(shippingSource)) {
    deliveryLabel = 'See shipping by option';
  } else if (knownShipping) {
    deliveryLabel = shippingCost > 0 ? `+ $${shippingCost.toFixed(2)} shipping` : 'Free shipping';
  }
  const sellerBadge = product.local_seller_type && (
    <p className="mt-2 text-xs font-semibold text-slate-700">
      {product.local_seller_type === 'individual' ? 'Local Seller' : 'Local Business'}
      {product.local_listing_city && ` · ${product.local_listing_city}, ${product.pickup_state}`}
    </p>
  );
  const sellerStorePath = publicProductStorePath(product);
  const businessLink = sellerStorePath && (
    <Link className="inline-flex min-h-11 items-center text-xs font-semibold underline" to={sellerStorePath}>Visit seller’s store</Link>
  );
  const shipsFrom = !product.catalog_preview && product.fulfillment?.kind === 'shipping'
    && !['cj', 'supplyline_plus', 'printify', 'supliful'].includes(shippingSource)
    ? product.fulfillment.region : null;
  const delivery = <div className="mt-1 space-y-0.5 text-xs text-gray-600">
    {shipsFrom?.city && shipsFrom.state && <p className="font-semibold">Ships from {shipsFrom.city}, {shipsFrom.state}</p>}
    <p>{deliveryLabel}</p>
  </div>;
  const rating = Number(product.average_rating);
  const reviewCount = Number(product.review_count);
  const ratingSummary = rating > 0 && rating <= 5 && reviewCount > 0 ? (
    <div className="mt-2 flex items-center gap-1">
      <Star aria-hidden="true" className="h-4 w-4 fill-current text-amber-600" />
      <span className="text-sm text-gray-600">{rating.toFixed(1)} out of 5 ({reviewCount})</span>
    </div>
  ) : null;
  const stock = Number.isFinite(product.stock_quantity) ? Number(product.stock_quantity) : Number.isFinite(product.total_inventory) ? Number(product.total_inventory) : null;
  const outOfStock = product.track_inventory !== false && ((stock !== null && stock <= 0) || (stock === null && product.in_stock === false));
  const sellerAsk = Number(product.seller_ask ?? product.seller_amount ?? buyerPrice);
  const affiliateId = String(affiliateRef || affiliateUid || '').trim() || undefined;

  const cartItem = () => ({
    productId: product.id,
    title: product.title,
    price: buyerPrice,
    sellerAsk,
    quantity: 1,
    image,
    sellerId: product.seller_id || 'unknown-seller',
    sellerName: product.profiles?.full_name || 'Seller',
    shippingCost,
    combinedShipping: getCombinedShippingPolicy(product),
    maxQuantity: getProductInventoryLimit(product) ?? undefined,
    commission_rate: commission.value,
    commission_type: commission.type === 'flat' ? 'flat_rate' : 'percentage',
    flat_commission_amount: commission.type === 'flat' ? commission.value : 0,
    affiliateId,
    isDigital: product.is_digital === true,
  });

  const handleAddToCart = (event: React.MouseEvent) => {
    stop(event);
    if (outOfStock || showcaseOnly) return;
    if (requiresProductDetails) {
      navigate(productUrl, { state: productNavigationState });
      return;
    }
    addToCart(cartItem() as any);
    navigate('/cart');
  };

  const handleBuyNow = (event: React.MouseEvent) => {
    stop(event);
    if (outOfStock || showcaseOnly) return;
    if (requiresProductDetails) {
      navigate(productUrl, { state: productNavigationState });
      return;
    }
    addToCart(cartItem() as any);
    navigate('/checkout');
  };

  const commonImageProps = {
    src: image,
    alt: product.title,
    onError: () => photoFirst ? setFailedPhotos(previous => new Set(previous).add(image)) : setImageFailed(true),
    loading: 'lazy' as const,
    decoding: 'async' as const,
  };

  const ProductLink = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
    <Link to={productUrl} state={productNavigationState} className={`block ${className}`} aria-label={`View ${product.title}`}>
      {children}
    </Link>
  );

  if (photoFirst && !eligiblePhoto) return <div className="border-b border-slate-200 px-2 py-2">
    <Link to={productUrl} state={productNavigationState} className="bz-text-link">{product.title} ↗</Link>
    <p className="text-sm text-slate-600">{new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(buyerPrice)}</p>
  </div>;

  const productShare = <ProductShareActions productId={String(product.id)} productUrl={productUrl} title={product.title} price={buyerPrice} businessView={showBusinessOptions} commission={showBusinessOptions ? affiliateAmount : 0} canPromote={isPublicAffiliateProduct(product)} />;

  const shareActions = phoneShopper
    ? <details className="marketplace-phone-share"><summary aria-label={`Share ${product.title}`}>Share</summary>{productShare}</details>
    : productShare;

  const purchaseButtons = purchaseVisible ? (
    <div className="flex w-full flex-col gap-2">
      <button type="button" onClick={handleAddToCart} disabled={outOfStock} className="w-full bg-gradient-to-r from-purple-500 to-indigo-500 disabled:opacity-50 text-white rounded-xl py-3 font-medium flex items-center justify-center">
        <ShoppingCart className="w-5 h-5 mr-2" />
        {outOfStock ? 'Out of Stock' : hasVariants ? 'Choose Options' : 'Add to Cart'}
      </button>
      {!phoneShopper && !(compactMarketplace && requiresProductDetails) && <button type="button" onClick={handleBuyNow} disabled={outOfStock} className="w-full bg-gray-900 disabled:opacity-50 text-white rounded-xl py-3 font-medium">
        {hasVariants ? 'Choose Options' : 'Buy Now'}
      </button>}
    </div>
  ) : null;

  const storeButtons = showStoreTools ? (
    <div className="marketplace-store-buttons space-y-2 [&>button]:w-full [&>button]:justify-center [&>button]:min-h-12 [&>button]:rounded-xl" onClick={stop} onMouseDown={stop} onPointerDown={stop}>
      {canAffiliate ? (
        <AddToAffiliateStoreButton
          productId={product.id}
          sellerId={product.seller_id || ''}
          productTitle={product.title}
          productPrice={buyerPrice}
          defaultCommissionRate={commission.type === 'percent' ? commission.value : 0}
          commissionType={commission.type === 'flat' ? 'flat_rate' : 'percentage'}
          flatCommissionAmount={commission.type === 'flat' ? commission.value : 0}
          productImage={image}
          productCategory={product.category || ''}
          productDescription={product.description || ''}
          size="sm"
          ctaText="Add to Store"
          addedText="In your affiliate store"
          showRemove={false}
          instantAdd
        />
      ) : null}
      {canSeller ? <AddToSellerStoreButton productId={product.id} size="sm" variant="button" addedText="In your seller store" showRemove={false} /> : null}
    </div>
  ) : null;

  const content = viewMode === 'list' ? (
    <div className="marketplace-card-list-body flex gap-5 p-5">
      <ProductLink className="w-32 shrink-0">
        <img {...commonImageProps} className="w-32 h-32 bg-white object-contain p-2 rounded-xl" />
      </ProductLink>
      <div className="min-w-0 flex-1">
        {promoterBadge && <div className="marketplace-badge mb-3">{promoterBadge}</div>}
        <ProductLink>
          <h3 className="text-lg font-semibold text-gray-900 hover:text-purple-600 line-clamp-2">{product.title}</h3>
          <p className="text-sm text-gray-500 mt-1 truncate">by {product.profiles?.full_name || 'Seller'}</p>
          {sellerBadge}
          {ratingSummary}
          <p className="text-2xl font-bold text-gray-900 mt-3">${buyerPrice.toFixed(2)}</p>
          {delivery}
          {affiliateEarnings}
        </ProductLink>
        <div className="mt-3 flex flex-col gap-2 [&>div]:w-full">{businessLink}{purchaseButtons}{storeButtons}{shareActions}</div>
      </div>
    </div>
  ) : (
    <div>
      <ProductLink>
        <div className="relative">
          <img {...commonImageProps} className={`${compact ? 'h-52' : 'h-56'} w-full bg-white object-contain p-2`} />
        </div>
        <div className={compact ? 'marketplace-card-info p-3' : 'marketplace-card-info p-5'}>
          {promoterBadge && <div className="marketplace-badge mb-3">{promoterBadge}</div>}
          <h3 className={`${compact ? 'text-sm' : 'text-lg'} font-semibold text-gray-900 hover:text-purple-600 line-clamp-2`}>{product.title}</h3>
          <p className="text-sm text-gray-500 mt-1 truncate">by {product.profiles?.full_name || 'Seller'}</p>
          {sellerBadge}
          {ratingSummary}
          <div className={`flex items-center justify-between ${compactMarketplace ? 'mt-2' : 'mt-3'}`}>
            <span className="text-2xl font-bold text-gray-900">${buyerPrice.toFixed(2)}</span>
          </div>
          {affiliateEarnings}
          {delivery}
        </div>
      </ProductLink>
      <div className={compact ? 'marketplace-card-actions p-3 pt-0' : 'marketplace-card-actions p-5 pt-0'}>
        <div className="flex flex-col gap-2 [&>div]:w-full">{businessLink}{purchaseButtons}{storeButtons}{shareActions}</div>
        {(!phoneShopper || !purchaseVisible) && <Link to={productUrl} state={productNavigationState} className={compactMarketplace ? "mt-1 min-h-11 text-gray-600 font-medium flex items-center justify-center" : "mt-2 w-full bg-gray-50 border border-gray-200 text-gray-700 rounded-xl py-3 font-medium flex items-center justify-center"}>
          <ExternalLink className="w-4 h-4 mr-2" /> View Product
        </Link>}
        {!compactMarketplace && <button type="button" onClick={(e) => stop(e)} className="mt-2 text-sm text-gray-500 hover:text-red-500 flex items-center gap-1"><Heart className="w-4 h-4" /> Save</button>}
      </div>
    </div>
  );

  if (!isPublicStoreProduct(product)) return null;
  if (showcaseOnly) return ctaMode === 'storefront' ? <article className="overflow-hidden rounded-xl border bg-white">
    <ProductLink>
      <img {...commonImageProps} className="aspect-square w-full object-contain p-2" />
      <div className="p-4"><p className="text-xs font-semibold text-amber-800">Showcase only</p>
        <h3 className="font-semibold">{product.title}</h3></div>
    </ProductLink>
  </article> : null;
  return <div className={`${compactMarketplace ? 'marketplace-compact-card ' : ''}${phoneShopper ? 'marketplace-phone-card ' : ''}bg-white rounded-2xl shadow-sm hover:shadow-xl border border-gray-100 overflow-hidden transition-all duration-300`}>{content}</div>;
};

export default CanonicalProductCard;
