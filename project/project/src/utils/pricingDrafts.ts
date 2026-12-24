import { normalizeUsState } from './locationMatching';
import { launchListingRate } from './approvedLaunchRates';

export const pricingOfferOptions = [
  ['daily_deal', 'Daily Deal (1 day)'], ['daily_deal_week', 'Daily Deal (7 days)'],
  ['featured_business', 'Featured Business (7 days)'], ['featured_business_month', 'Featured Business (30 days)'],
  ['weekly_boost', 'Weekly Boost'], ['monthly_boost', 'Monthly Boost'],
  ['monthly_business_plan', 'Monthly package (feature + 4 deal days)'], ['verified_pro', 'Service: Verified Pro'],
  ['category_sponsor', 'Service: Category Sponsor'], ['pro_retailer', 'Retail: Pro'],
  ['enterprise_retailer', 'Retail: Enterprise'], ['re_agent', 'Real estate: Agent'],
  ['re_brokerage', 'Real estate: Brokerage'], ['auto_independent', 'Auto: Independent dealer'],
  ['auto_franchise', 'Auto: Franchise dealer'],
  ['property_visibility_25', 'Real estate: up to 25 active listings/month'],
  ['property_visibility_unlimited', 'Real estate: unlimited active listings/month'],
  ['rental_visibility_25', 'Rentals & Airbnb: up to 25 active listings/month'],
  ['rental_visibility_unlimited', 'Rentals & Airbnb: unlimited active listings/month'],
  ['vehicle_visibility_25', 'Vehicles: up to 25 active listings/month'],
  ['vehicle_visibility_unlimited', 'Vehicles: unlimited active listings/month'],
  ['private_home_visibility_25', 'Private homes: up to 25 active listings/month'],
  ['private_home_visibility_unlimited', 'Private homes: unlimited active listings/month'],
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
export function listingSlotQuote(
  active: number,
  standardCents: number | null = launchListingRate.standardMonthlyCents,
  unlimitedCents: number | null = launchListingRate.unlimitedMonthlyCents,
) {
  if (!Number.isSafeInteger(active) || active < 0) throw new Error('Active listing count must be a nonnegative whole number.');
  for (const rate of [standardCents, unlimitedCents]) {
    if (rate !== null && (!Number.isSafeInteger(rate) || rate < 0)) throw new Error('Invalid monthly plan rate.');
  }
  const { freeActiveSlots, maxStandardActiveSlots } = launchListingRate;
  const tier = active <= freeActiveSlots ? 'free' : active <= maxStandardActiveSlots ? 'up_to_25' : 'unlimited';
  return { active, tier, freeUsed: Math.min(freeActiveSlots, active), freeAvailable: Math.max(0, freeActiveSlots - active),
    paid: Math.max(0, active - freeActiveSlots),
    amountCents: tier === 'free' ? 0 : tier === 'up_to_25' ? standardCents : unlimitedCents };
}

export function draftMarketTier(tier: string) {
  if (!['small','medium','large'].includes(tier)) throw new Error('Select a market size.');
  return {scope_key:'tier:'+tier, target_owner_id:null, market_city:null, market_state:null, market_tier:tier, valid_until:null};
}
