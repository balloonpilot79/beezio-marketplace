import { createSupabaseAdmin } from './supabase';
import { PLATFORM_FEE_PER_ORDER_CENTS } from '../../../shared/marketplaceOrderV3';

export type FeePromotion = { waived: boolean; revision: number };
export const feePromotionEnabled = () => process.env.BEEZIO_MARKETPLACE_ORDER_PRICING_V3 === 'true' &&
  process.env.BEEZIO_MARKETPLACE_ITEM_PRICING_V2 === 'true' &&
  process.env.BEEZIO_MARKETPLACE_FEE_PROMOTION === 'true';
export function parseFeePromotion(row: any): FeePromotion {
  if (typeof row?.waived !== 'boolean' || !Number.isSafeInteger(row?.revision) || row.revision < 0) {
    throw new Error('Invalid fee promotion settings');
  }
  return { waived: row.waived, revision: row.revision };
}
export async function readFeePromotion(db: ReturnType<typeof createSupabaseAdmin>) {
  const {data,error} = await db.from('marketplace_fee_promotion').select('waived,revision').eq('singleton',true).single();
  if (error) throw error;
  return parseFeePromotion(data);
}
export async function readMarketplaceFeeForNewOrder(db: ReturnType<typeof createSupabaseAdmin>) {
  const snapshot = feePromotionEnabled() ? await readFeePromotion(db) : null;
  return { cents: snapshot?.waived ? 0 : PLATFORM_FEE_PER_ORDER_CENTS, snapshot };
}
