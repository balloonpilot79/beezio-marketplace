// Published buyer prices are calculated before this projection. Checkout reads
// the authoritative values on the server when it creates the order and ledger.
const PRIVATE_PRODUCT_FIELDS = [
  'commission', 'commission_rate', 'commission_type', 'flat_commission_amount',
  'affiliate_commission_rate', 'affiliate_commission_type', 'affiliate_commission_value',
  'affiliate_payout_amount', 'affiliate_percent', 'affiliate_floor_cents',
  'partner_commission_percent', 'is_recurring_commission', 'seller_ask', 'seller_ask_price',
  'seller_amount', 'seller_payout_amount', 'seller_markup_amount', 'supplier_cost_amount',
  'influencer_allocation_amount', 'platform_fee', 'paypal_processing_allowance',
] as const;

export function hidePublicProductEconomics<T extends Record<string, any>>(product: T): T {
  const safe = { ...product };
  for (const field of PRIVATE_PRODUCT_FIELDS) delete safe[field];
  if (Array.isArray(safe.variants)) {
    Object.assign(safe, { variants: safe.variants.map(hidePublicProductEconomics) });
  }
  return safe;
}
