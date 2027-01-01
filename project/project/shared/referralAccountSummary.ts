import { referralPaymentBlockReason } from './referralPaymentState';
/** Read-only referral account projection. It never creates or pays a reward.
 * All source records must originate from an authenticated owner's persisted
 * order ledger, not an invite, click, browser amount or client-supplied ID. */
export type ReferralAssignment = { id: string; recruited_profile_id: string; recruited_role: string };
export type ReferralSnapshot = { id: string; order_id?: string | null; status: string; amount: number | string; created_at: string; hold_release_at?: string | null; paid_at?: string | null };
export type ReferralOrderState = { id: string; status?: string | null; payment_status?: string | null; dispute_status?: string | null; provider_capture_id?: string | null; paid_at?: string | null };
type Bucket = 'pending' | 'disputed' | 'ready' | 'paid' | 'review';
const cents = (value: number | string): number => {
  if ((typeof value === 'string' && !value.trim()) || !Number.isFinite(Number(value)) || Number(value) < 0) throw new Error('Invalid persisted referral amount');
  const amount = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(amount)) throw new Error('Unsafe persisted referral amount');
  return amount;
};
const lower = (value: unknown) => String(value ?? '').trim().toLowerCase();
const captureRecorded = (order: ReferralOrderState | undefined) => Boolean(order?.provider_capture_id?.trim() && order.paid_at && Number.isFinite(Date.parse(order.paid_at)));
const currentConfirmedOrder = (order: ReferralOrderState | undefined) =>
  Boolean(order && captureRecorded(order) && ['paid', 'completed', 'succeeded'].includes(lower(order.payment_status)) &&
    !referralPaymentBlockReason(order));
const disputeOpen = (order: ReferralOrderState | undefined) => Boolean(order && captureRecorded(order) &&
  ['paid','completed','succeeded','refund_pending'].includes(lower(order.payment_status)) &&
  !['lost'].includes(lower(order.dispute_status)) && !/cancel|fail|denied|declin|void|chargeback|revers/.test(lower(order.status)) &&
  (lower(order.dispute_status) === 'open' || lower(order.payment_status) === 'refund_pending'));
const uniqueRows = <T extends { id: string }>(rows: T[]): T[] => {
  const seen = new Set<string>();
  return rows.filter(row => {
    if (!row.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
};

export function buildReferralAccountSummary(assignments: ReferralAssignment[], snapshots: ReferralSnapshot[], orders: ReferralOrderState[]) {
  const shoppers = new Set<string>(), businesses = new Set<string>();
  for (const row of uniqueRows(assignments)) {
    if (!row.recruited_profile_id) continue;
    if (row.recruited_role === 'buyer') shoppers.add(row.recruited_profile_id);
    if (['seller', 'affiliate'].includes(row.recruited_role)) businesses.add(row.recruited_profile_id);
  }
  const orderById = new Map(orders.map(row => [row.id, row]));
  const qualified = new Set<string>();
  const balances: Record<Bucket, number> = { pending: 0, disputed: 0, ready: 0, paid: 0, review: 0 };
  let paidBeforeReviewCents = 0;
  const activity = uniqueRows(snapshots).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(row => {
    const amountCents = cents(row.amount);
    const normalized = lower(row.status);
    let bucket: Bucket = 'review';
    const order = row.order_id ? orderById.get(row.order_id) : undefined;
    if (row.order_id && currentConfirmedOrder(order)) {
      if (normalized === 'pending_hold') bucket = 'pending';
      if (normalized === 'on_hold_dispute') bucket = 'disputed';
      if (normalized === 'ready_to_pay') bucket = 'ready';
      if (normalized === 'paid') bucket = 'paid';
      if (bucket !== 'review' && bucket !== 'disputed' && amountCents > 0) qualified.add(row.order_id);
    } else if (disputeOpen(order) && ['pending_hold','ready_to_pay','on_hold_dispute'].includes(normalized)) {
      bucket = 'disputed';
    }
    if (bucket === 'review' && normalized === 'paid') paidBeforeReviewCents += amountCents;
    balances[bucket] += amountCents;
    // Deliberately omit order/payee/profile IDs and every other user's details.
    return { status: bucket, amountCents, recordedAt: row.created_at, holdReleaseAt: bucket === 'pending' ? row.hold_release_at || null : null, paidAt: normalized === 'paid' ? row.paid_at || null : null };
  });
  if (![...Object.values(balances),paidBeforeReviewCents].every(Number.isSafeInteger)) throw new Error('Referral totals exceed the supported currency range');
  return {
    referredShoppers: shoppers.size,
    referredBusinesses: businesses.size,
    qualifyingOrders: qualified.size,
    balances,
    paidBeforeReviewCents,
    recentActivity: activity.slice(0, 25),
  };
}

export type ReferralAccountSummary = ReturnType<typeof buildReferralAccountSummary>;
