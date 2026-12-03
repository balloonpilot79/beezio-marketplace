import type { BusinessDirectoryListing } from './businessDirectoryListing';
import { getServiceAreaState } from './serviceBookings';
import { resolveStoredAffiliateCommission } from './productPricing';

export const DIRECT_DEAL_TAG = 'beezio-direct-deal';

export function getOfferCommission(product: Parameters<typeof resolveStoredAffiliateCommission>[0]) {
  if (!product.affiliate_enabled || ![
    product.affiliate_payout_amount, product.flat_commission_amount, product.affiliate_commission_value,
    product.affiliate_commission_rate, product.commission_rate,
  ].some(amount => Number(amount) > 0)) return null;
  const commission = resolveStoredAffiliateCommission(product);
  return commission.value > 0 ? commission : null;
}

type ProductFulfillment = {
  is_digital?: boolean;
  restaurant_special?: boolean;
  restaurant_window?: { startsAt?: string; endsAt?: string };
  pickup_mode?: string;
  local_listing_city?: string | null;
  pickup_state?: string;
  pickup_zip?: string;
  service_details?: { state?: unknown; zipCodes?: unknown };
};

export function offerFulfillment(product: ProductFulfillment, directory: BusinessDirectoryListing | null, sellerRegion?: { city: string; state: string; zip?: string } | null) {
  const shippingRegion = directory ? { city: directory.city, state: directory.state, zip: directory.zip } : sellerRegion || null;
  if (product.is_digital) return { kind: 'digital', region: shippingRegion } as const;
  if (product.service_details) {
    const zipCodes = Array.isArray(product.service_details.zipCodes)
      ? product.service_details.zipCodes.filter((zip): zip is string => typeof zip === 'string' && /^\d{5}$/.test(zip))
      : [];
    const state = getServiceAreaState(product.service_details);
    const matchingDirectory = directory?.state === state && directory.zip && zipCodes.includes(directory.zip);
    const matchingSeller = sellerRegion?.state === state && sellerRegion.zip && zipCodes.includes(sellerRegion.zip);
    return { kind: 'service', state, city: matchingDirectory ? directory.city : matchingSeller ? sellerRegion.city : '', zipCodes } as const;
  }
  if (product.pickup_mode === 'pickup' || product.pickup_mode === 'both') {
    return {
      kind: product.restaurant_special ? 'restaurant' : product.pickup_mode === 'both' ? 'both' : 'pickup',
      state: product.pickup_state,
      city: product.local_listing_city || (directory?.zip && directory.zip === product.pickup_zip ? directory.city : ''),
      zipCodes: product.pickup_zip ? [product.pickup_zip] : [],
      startsAt: product.restaurant_window?.startsAt,
      endsAt: product.restaurant_window?.endsAt,
    } as const;
  }
  return { kind: 'shipping', region: shippingRegion } as const;
}

export type OfferFulfillment = ReturnType<typeof offerFulfillment>;

export function matchesOfferArea(fulfillment: OfferFulfillment, area: { city?: string; state?: string; zip?: string }, scope: 'local' | 'state' | 'nationwide') {
  if (scope === 'nationwide') return true;
  const region = 'region' in fulfillment ? fulfillment.region : fulfillment;
  if (!region || !area.state || region.state !== area.state) return false;
  if (scope === 'state') return true;
  if ('zipCodes' in region && region.zipCodes.length && area.zip) return region.zipCodes.includes(area.zip);
  if ('zip' in region && area.zip && region.zip === area.zip) return true;
  return Boolean(area.city && region.city?.toUpperCase() === area.city.toUpperCase());
}
