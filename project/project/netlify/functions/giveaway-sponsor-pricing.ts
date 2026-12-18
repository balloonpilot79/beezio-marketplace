import type { Handler } from '@netlify/functions';
import { requireSellerOrAdmin } from './_lib/auth';
import { json } from './_lib/http';

// Merchant pricing is never embedded in client bundles or public giveaway data.
const headers = {'Cache-Control':'private, no-store', 'Vary':'Authorization', 'X-Content-Type-Options':'nosniff'};
export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET') return json(405, {error:'Method not allowed'}, headers);
  try {
    await requireSellerOrAdmin(event);
    const raw = process.env.BEEZIO_GIVEAWAY_SPONSOR_PRICING || '';
    const tiers: unknown = JSON.parse(raw);
    if (!Array.isArray(tiers) || !tiers.length || tiers.length > 10 ||
        !tiers.every(t => t && Number.isSafeInteger(t.prize_cents) && t.prize_cents > 0 &&
          Number.isSafeInteger(t.fee_cents) && t.fee_cents >= 0)) {
      return json(503, {error:'Pricing temporarily unavailable'}, headers);
    }
    return json(200, {tiers: tiers.map(t=>({prize_cents:t.prize_cents,fee_cents:t.fee_cents}))}, headers);
  } catch (error) {
    const status=Number((error as {statusCode?:number})?.statusCode);
    return json(status===401||status===403?status:503,{error:status===401||status===403?'Business access required':'Pricing temporarily unavailable'},headers);
  }
};
