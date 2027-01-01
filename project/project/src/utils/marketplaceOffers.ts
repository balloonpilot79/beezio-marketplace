import { publicReviewRead } from './publicReviewRead';
import type { OfferFulfillment } from '../../shared/marketplaceOffers';
import { formatRestaurantWindow } from '../../shared/restaurantWindow';
import { supabase } from '../lib/supabase';

export type MarketplaceOffer = {
  id: string;
  title: string;
  seller: string;
  price: number;
  description?: string;
  images: string[];
  category?: string;
  businessType?: string;
  fulfillment: OfferFulfillment;
  distribution_scope?: unknown;
  commission?: { type: 'flat' | 'percent'; value: number };
};

export async function loadMarketplaceOffers(view: 'affiliate' | 'direct-deals', signal: AbortSignal, accountId?: string) {
  const headers: HeadersInit = {};
  if (view === 'affiliate') {
    const { data } = await supabase.auth.getSession();
    if (!data.session || data.session.user.id !== accountId) throw new Error('Sign in to browse affiliate offers.');
    headers.Authorization = 'Bearer ' + data.session.access_token;
  }
  const products: MarketplaceOffer[] = [];
  for (let offset = 0; ;) {
    const response = await fetch(`/api/public/marketplace/products?view=${view}&offset=${offset}`, view === 'direct-deals' ? publicReviewRead({headers,signal}) : {headers,signal});
    const page = await response.json();
    if (!response.ok || !page.ok || !Array.isArray(page.products)) {
      throw new Error(page.error || 'Could not load marketplace offers.');
    }
    products.push(...page.products);
    if (!Number.isSafeInteger(page.next_offset) || page.next_offset <= offset) return products;
    offset = page.next_offset;
  }
}

export function describeOfferFulfillment(fulfillment: OfferFulfillment) {
  if (fulfillment.kind === 'digital') return 'Digital delivery';
  if (fulfillment.kind === 'shipping') return 'Ships to eligible addresses';
  const area = [fulfillment.city, fulfillment.state, fulfillment.zipCodes.join(', ')].filter(Boolean).join(' ');
  if (fulfillment.kind === 'service') return `Booked service · ${area}`;
  if (fulfillment.kind === 'both') return `Shipping or pickup · ${area}`;
  if (fulfillment.kind === 'restaurant' && fulfillment.startsAt && fulfillment.endsAt) {
    return `Pickup only · ${area} · ${formatRestaurantWindow(fulfillment.startsAt, fulfillment.endsAt)}`;
  }
  return area ? `Pickup only · ${area}` : 'Pickup only';
}
