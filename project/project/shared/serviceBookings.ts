import { normalizeUsState } from './usStates';

export const serviceKinds = {
  lawn_care: 'Lawn care and landscaping',
  snow_removal: 'Snow removal',
  tree_service: 'Tree care and trimming',
  home_service: 'Home maintenance and cleaning',
  event_service: 'Events and catering',
  lessons: 'Lessons and consultations',
  other: 'Other local service',
} as const;
export type ServiceKind = keyof typeof serviceKinds;
export type ServiceFunding = 'buyer_price' | 'seller_payout';
export type ServiceDetails = {
  kind: ServiceKind;
  amountCents: number;
  commissionCents: number;
  funding: ServiceFunding;
  state?: string;
  zipCodes: string[];
  terms: string;
};
export type ServicePosition = { lat: number; lng: number; accuracy: number };
export type ServiceAddress = {
  line1: string; line2: string; city: string; state: string; zip: string;
  access: string; position?: ServicePosition;
};
export type ServiceSlot = { id: string; starts_at: string; ends_at: string };
export const serviceUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function servicePricing(amountCents: number, commissionCents: number, funding: ServiceFunding) {
  if (funding !== 'buyer_price' && funding !== 'seller_payout') return null;
  if (!Number.isSafeInteger(amountCents) || !Number.isSafeInteger(commissionCents)
    || amountCents < 1 || commissionCents < 0 || !Number.isSafeInteger(amountCents + commissionCents)) return null;
  if (funding === 'seller_payout' && commissionCents >= amountCents) return null;
  const sellerCents = funding === 'seller_payout' ? amountCents - commissionCents : amountCents;
  return { sellerCents, commissionCents, subtotalCents: sellerCents + commissionCents };
}

export function parseServiceDetails(value: any): ServiceDetails | null {
  if (!value || !Object.prototype.hasOwnProperty.call(serviceKinds, value.kind) || !servicePricing(value.amountCents, value.commissionCents, value.funding)) return null;
  if (!Array.isArray(value.zipCodes) || !value.zipCodes.length || value.zipCodes.length > 100 ||
      value.zipCodes.some((zip: unknown) => typeof zip !== 'string' || !/^\d{5}$/.test(zip))) return null;
  const state = value.state === undefined ? undefined : normalizeUsState(value.state);
  if (state === '') return null;
  const terms = typeof value.terms === 'string' ? value.terms.trim() : '';
  if (!terms || terms.length > 3000) return null;
  return { kind: value.kind, amountCents: value.amountCents, commissionCents: value.commissionCents, funding: value.funding,
    ...(state ? { state } : {}), zipCodes: [...new Set<string>(value.zipCodes)], terms };
}

// Listings and booking snapshots created before service states were supported were Iowa-only.
export function getServiceAreaState(offer: { state?: unknown }): string {
  return offer.state === undefined ? 'IA' : normalizeUsState(offer.state);
}

export function matchesServiceAddress(offer: Pick<ServiceDetails, 'state' | 'zipCodes'>, address: Pick<ServiceAddress, 'state' | 'zip'>) {
  return getServiceAreaState(offer) === address.state && offer.zipCodes.includes(address.zip);
}

export function parseServicePosition(value: any): ServicePosition | undefined {
  if (!value || ![value.lat, value.lng, value.accuracy].every(Number.isFinite) ||
      Math.abs(value.lat) > 90 || Math.abs(value.lng) > 180 || value.accuracy < 0) return undefined;
  return { lat: value.lat, lng: value.lng, accuracy: value.accuracy };
}

export function parseServiceAddress(value: any): ServiceAddress | null {
  const field = (key: string, limit: number) =>
    typeof value?.[key] === 'string' ? value[key].trim().slice(0, limit) : '';
  const line1 = field('line1', 160);
  const city = field('city', 100);
  const state = normalizeUsState(field('state', 40));
  const zip = field('zip', 40);
  if (!line1 || !city || !state || !/^\d{5}$/.test(zip)) return null;
  return { line1, line2: field('line2', 120), city, state, zip, access: field('access', 500),
    position: parseServicePosition(value?.position) };
}

export function formatServiceSlot(slot: ServiceSlot) {
  const start = new Date(slot.starts_at);
  return `${start.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} – ${new Date(slot.ends_at).toLocaleTimeString(undefined, { timeStyle: 'short' })}`;
}
