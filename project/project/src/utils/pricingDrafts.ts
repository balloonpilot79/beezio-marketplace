import { normalizeUsState } from './locationMatching';

export const pricingOfferOptions = [
  ['daily_deal', 'Daily Deal (1 day)'], ['daily_deal_week', 'Daily Deal (7 days)'],
  ['featured_business', 'Featured Business (7 days)'], ['featured_business_month', 'Featured Business (30 days)'],
  ['weekly_boost', 'Weekly Boost'], ['monthly_boost', 'Monthly Boost'],
  ['monthly_business_plan', 'Monthly package (feature + 4 deal days)'], ['verified_pro', 'Service: Verified Pro'],
  ['category_sponsor', 'Service: Category Sponsor'], ['pro_retailer', 'Retail: Pro'],
  ['enterprise_retailer', 'Retail: Enterprise'], ['re_agent', 'Real estate: Agent'],
  ['re_brokerage', 'Real estate: Brokerage'], ['auto_independent', 'Auto: Independent dealer'],
  ['auto_franchise', 'Auto: Franchise dealer'], ['property_visibility', 'Real estate: listings after first five'],
  ['rental_visibility', 'Rentals & Airbnb: listings after first five'],
  ['vehicle_visibility', 'Dealership: listings after first five'], ['private_home_visibility', 'Private home: listings after first five'],
] as const;

export function draftPriceCents(value: string): number | null {
  if (value.trim() === '') return null;
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim())) throw new Error('Enter a nonnegative dollar amount with up to two decimal places.');
  const [dollars, decimal = ''] = value.trim().split('.');
  const result = Number(dollars) * 100 + Number(decimal.padEnd(2, '0'));
  if (result > 100000000) throw new Error('Amount exceeds draft limit.');
  return result;
}
export function draftScope(owner: string, expiration: string) {
  const id = owner.trim().toLowerCase();
  if (!id) return { scope_key: 'all', target_owner_id: null, valid_until: null };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new Error('Enter the verified business owner account ID.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiration) || expiration < new Date().toISOString().slice(0, 10)) throw new Error('Choose a future or current sample offer expiration date.');
  return { scope_key: id, target_owner_id: id, valid_until: expiration };
}

export function draftMarket(city: string, state: string) {
  const normalized = city.trim().toLowerCase();
  const abbreviation = normalizeUsState(state);
  if (!normalized || normalized.length > 100 || !abbreviation) throw new Error('Enter a town and a valid US state.');
  return { scope_key: 'town:' + abbreviation + ':' + normalized, target_owner_id: null, market_city: normalized, market_state: abbreviation, valid_until: null };
}

// A free slot is reusable. Historical listings, rejected reviews and sold,
// withdrawn or expired inventory never consume a live listing slot.
export type ListingSlot = { moderation: string; availability: string; expires_at: string | null };
export function activeListingSlots(listings: readonly ListingSlot[], now = Date.now()) {
  return listings.filter(l => l.moderation === 'approved' && ['available','pending'].includes(l.availability) &&
    l.expires_at !== null && Date.parse(l.expires_at) > now).length;
}
export function listingSlotQuote(active: number, perSlotCents: number | null) {
  if (!Number.isSafeInteger(active) || active < 0) throw new Error('Active listing count must be a nonnegative whole number.');
  if (perSlotCents !== null && (!Number.isSafeInteger(perSlotCents) || perSlotCents < 0)) throw new Error('Invalid per-slot rate.');
  const paid = Math.max(0, active - 5);
  return { active, freeUsed: Math.min(5, active), freeAvailable: Math.max(0, 5 - active), paid, amountCents: paid === 0 ? 0 : perSlotCents === null ? null : paid * perSlotCents };
}

export function draftMarketTier(tier: string) {
  if (!['small','medium','large'].includes(tier)) throw new Error('Select a market size.');
  return {scope_key:'tier:'+tier, target_owner_id:null, market_city:null, market_state:null, market_tier:tier, valid_until:null};
}
