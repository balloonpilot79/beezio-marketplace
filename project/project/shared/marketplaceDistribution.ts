export const productMarketChoices = [
  { value: 'local', label: 'Local', description: 'Show this only in your home town.' },
  { value: 'state', label: 'Statewide', description: 'Show this in your town and your state marketplace.' },
  { value: 'nationwide', label: 'Nationwide', description: 'Show this in your town, your state, and the full marketplace.' },
] as const;

export type ProductDistributionScope = typeof productMarketChoices[number]['value'];
type Place = { city?: string | null; state?: string | null; zip?: string | null };
const normalized = (value?: string | null) => value?.trim().toUpperCase() || '';

export function readProductDistributionScope(value: unknown): ProductDistributionScope | null {
  return value === 'local' || value === 'state' || value === 'nationwide' ? value : null;
}

/** An affirmative override cannot widen pickup eligibility or invent a seller's location.
 * null means the existing fulfillment/market logic owns the decision.
 */
export function allowsProductDistribution(
  reach: unknown, origin: Place | null | undefined, viewer: Place | null | undefined,
  scope: ProductDistributionScope, pickupOnly = false,
): boolean {
  if (pickupOnly && scope !== 'local') return false;
  if (reach == null) return true;
  const distribution = readProductDistributionScope(reach);
  if (!distribution) return false;
  if (scope === 'nationwide') return distribution === 'nationwide';
  const state = normalized(origin?.state);
  if (!state || state !== normalized(viewer?.state)) return false;
  if (scope === 'state') return distribution !== 'local';
  const city = normalized(origin?.city);
  return Boolean(city && city === normalized(viewer?.city) ||
    origin?.zip && viewer?.zip && origin.zip === viewer.zip);
}
