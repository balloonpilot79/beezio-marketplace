export const PREMIUM_FEATURES = {
  featured_business: 'Featured business',
  promoted_product: 'Promoted product',
  promoted_service: 'Promoted service',
  featured_special: 'Featured special',
  advertising_local: 'Local advertising',
  advertising_state: 'Statewide advertising',
  advertising_national: 'Nationwide advertising',
  storefront_design: 'Premium storefront design',
  business_analytics: 'Advanced business analytics',
} as const;

export type PremiumFeature = keyof typeof PREMIUM_FEATURES;
export type PremiumSetting = { feature_key: PremiumFeature; proposed_price_cents: number | null; ready_for_launch: boolean };
export type TicketAuthorization = {
  seller_id: string;
  business_name: string;
  authorization_scope: string;
  verification_reference: string;
  expires_on: string;
  active: boolean;
};

export function validPremiumSetting(value: Partial<PremiumSetting>) {
  return typeof value.feature_key === 'string' &&
    Object.hasOwn(PREMIUM_FEATURES, value.feature_key) &&
    typeof value.ready_for_launch === 'boolean' &&
    (value.proposed_price_cents === null ? !value.ready_for_launch :
      Number.isInteger(value.proposed_price_cents) &&
      Number(value.proposed_price_cents) > 0 && Number(value.proposed_price_cents) <= 10000000);
}

export function validTicketAuthorization(value: TicketAuthorization, today: string) {
  const expires = new Date(value.expires_on + 'T00:00:00Z');
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value.seller_id) &&
    value.business_name.length >= 2 && value.business_name.length <= 160 &&
    value.authorization_scope.length >= 3 && value.authorization_scope.length <= 500 &&
    value.verification_reference.length >= 3 && value.verification_reference.length <= 500 &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.expires_on) && Number.isFinite(expires.getTime()) &&
    expires.toISOString().slice(0, 10) === value.expires_on && value.expires_on >= today;
}
