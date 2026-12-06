// Pricing waivers come from a service-only database lookup, never from a cart or UI request.
type Client = {
  rpc: (...args: any[]) => any;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function retailSellerKey(value: unknown): string {
  const key = String(value ?? '').trim();
  return uuid.test(key) ? key.toLowerCase() : '';
}

export class RetailPricingUnavailable extends Error {
  constructor() {
    super('Business pricing could not be verified. Please try again shortly.');
  }
}

export async function loadRetailFeeWaiverSellerIds(db: Client, sellerIds: readonly unknown[]) {
  if (process.env.BEEZIO_B2B_DEPLOY_ENABLED !== 'true') return new Set<string>();
  const requestedIds = [...new Set(sellerIds.map(retailSellerKey).filter(Boolean))];
  const eligible = new Set<string>();
  for (let offset = 0; offset < requestedIds.length; offset += 100) {
    const batch = requestedIds.slice(offset, offset + 100);
    let result;
    try {
      result = await db.rpc('retail_fee_waiver_seller_ids', { p_seller_ids: batch });
    } catch {
      throw new RetailPricingUnavailable();
    }
    const { data, error } = result ?? {};
    if (error || !Array.isArray(data)) throw new RetailPricingUnavailable();
    const allowed = new Set(batch);
    for (const row of data) {
      const sellerId = retailSellerKey(row?.seller_id);
      if (!allowed.has(sellerId)) throw new RetailPricingUnavailable();
      eligible.add(sellerId);
    }
  }
  return eligible;
}
