import { isPublicStoreProduct } from '../../shared/publicProductVisibility';
import { publicReviewRead } from './publicReviewRead';

// Review-only read of an already-authorized public product projection. No
// alternate table or guessed owner fallback; authoritative unlisting wins.
export async function requestReviewProduct(id:string, store:string, signal:AbortSignal) {
  const query = new URLSearchParams({id,pricing:'published'});
  if (store) query.set('store',store);
  const response = await fetch('/api/public/product/get?' + query, publicReviewRead({signal}, true));
  if (response.status===404) return {kind:'missing' as const};
  if (!response.ok) throw new Error('Product details are temporarily unavailable. Please try again.');
  const payload = await response.json();
  const product = payload?.product;
  if (product?.id !== id || !isPublicStoreProduct(product)) return {kind:'missing' as const};
  // public-product-get produces an actual seller storefront/placement projection;
  // an arbitrary requested slug alone does not prove this product belongs there.
  const ownedStore = Boolean(store && [product.storefront_slug, payload.store_settings?.subdomain].some(slug => typeof slug === 'string' && slug.toLowerCase() === store.toLowerCase()));
  const verifiedPlacement = Boolean(store && (product.storefront_id || product.affiliate_id));
  if (store && !ownedStore && !verifiedPlacement) return {kind:'missing' as const};
  if (String(product.status).toLowerCase() === 'store_only' && !ownedStore) return {kind:'missing' as const};
  return {kind:'ready' as const, product:payload.product, storeSettings:payload.store_settings || null};
}
