// Main Street onboarding maps business types to existing tools, not new account roles or prices.
export const businessIndustries = [
  { id: 'retail', title: 'Retail shop, maker or vendor', description: 'Open your own storefront, add products and choose local pickup or shipping.', intent: 'sell', tools: [ ['Add a product', '/business/products/add'], ['Post a local deal', '/business/community?compose=deal'], ['Create a Direct Deal', '/business/products/add?offer=direct-deal'] ] },
  { id: 'restaurant', title: 'Restaurant, cafe or bar', description: 'Show your menu, hours and specials; offer pickup when available.', intent: 'community', tools: [ ['Digital menu', '/business/menu'], ['Post a special', '/business/community?compose=deal'] ] },
  { id: 'services', title: 'Local service, contractor or salon', description: 'List services, service areas, contact and booking links. Online booking where available.', intent: 'community', tools: [ ['Edit your service information', '/business/community'], ['Post a special', '/business/community?compose=deal'] ] },
  { id: 'real-estate', title: 'Real estate agent or property owner', description: 'Show properties with photos and direct contact; professional listings require verification.', intent: 'community', tools: [ ['Manage property listings', '/business/listings?kind=property'], ['Edit your business page', '/business/community'] ] },
  { id: 'auto', title: 'Auto dealership or vehicle seller', description: 'Showcase vehicles, inventory and contact details; professional listings require verification.', intent: 'community', tools: [ ['Manage vehicle listings', '/business/listings?kind=vehicle'], ['Edit your business page', '/business/community'] ] },
  { id: 'lodging', title: 'Hotel, lodging or rental host', description: 'Show your business, photos, official booking link and current offers. Rentals use property listing tools; check the applicable terms.', intent: 'community', tools: [ ['Edit your lodging page and booking link', '/business/community'], ['Manage rental listings', '/business/listings?kind=property'] ] },
  { id: 'events', title: 'Tourism, attraction or event venue', description: 'Feature attractions, events, hours and official ticket or booking links.', intent: 'community', tools: [ ['Manage events', '/business/events'], ['Edit your business page', '/business/community'] ] },
] as const;
export type BusinessIndustryId = typeof businessIndustries[number]['id'];
export function getBusinessIndustry(value: unknown) {
  return businessIndustries.find(industry => industry.id === value);
}
export function businessSetupPath(industry: BusinessIndustryId) {
  return '/store-builder?' + new URLSearchParams({ industry });
}
// Only these exact onboarding destinations may be carried through email verification.
export function businessSetupContinuation(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\/store-builder\?industry=[a-z-]+$/.test(value)) return null;
  const industry = getBusinessIndustry(new URL(value, 'https://beezio.co').searchParams.get('industry'));
  return industry ? businessSetupPath(industry.id) : null;
}
export function businessSetupSignupPath(industry: BusinessIndustryId, recruit?: string | null) {
  const item = getBusinessIndustry(industry)!;
  const params = new URLSearchParams({ intent: item.intent, next: businessSetupPath(industry) });
  if (recruit?.trim()) params.set('recruit', recruit.trim());
  return '/signup?' + params;
}
