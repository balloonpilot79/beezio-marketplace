import { buildAdminEmailAllowlist } from '../../../shared/adminAccess';

type CaptureUser = { id?: string | null; email?: string | null; email_confirmed_at?: string | null; confirmed_at?: string | null };
type CaptureOrder = {
  id?: unknown;
  buyer_id?: unknown;
  provider_order_id?: unknown;
  payment_provider?: unknown;
  payment_status?: unknown;
  provider_capture_id?: unknown;
  paid_at?: unknown;
};

const text = (value: unknown) => String(value || '').trim();

/** No fallback to an arbitrary provider ID, non-PayPal order or missing owner. */
export function isCaptureOrderIdentity(order: CaptureOrder | null | undefined, providerOrderId: string) {
  return Boolean(order && text(order.id) && text(order.buyer_id) &&
    text(order.provider_order_id) === providerOrderId &&
    text(order.payment_provider).toLowerCase() === 'paypal');
}

/** Read-only and exact buyer profile linkage. Do not resolve/create profiles,
 * use user metadata/email matching, or infer access from seller/affiliate IDs.
 * A legacy order without proven buyer ownership must be reviewed by support. */
export async function readCaptureBuyerUserId(db: any, order: CaptureOrder): Promise<string | null> {
  const buyerId = text(order.buyer_id);
  if (!buyerId) return null;
  try {
    const { data, error } = await db.from('profiles')
      .select('id,user_id').eq('id', buyerId).maybeSingle();
    const userId = text(data?.user_id);
    return !error && text(data?.id) === buyerId && userId ? userId : null;
  } catch { return null; }
}

export async function isCaptureOrderBuyer(db: any, user: CaptureUser, order: CaptureOrder) {
  const authId = text(user.id);
  return Boolean(authId && await readCaptureBuyerUserId(db, order) === authId);
}

/** Existing verified admin grant/allowlist, without the profile-creating auth
 * fallback. A role from client metadata or a mutable request is not authority.
 * Admin authority is for saved paid-order repair only, never another order's
 * new provider capture. */
export async function isCaptureRepairAdmin(db: any, user: CaptureUser) {
  const authId = text(user.id);
  if (!authId) return false;
  const email = text(user.email).toLowerCase();
  if (email && text(user.email_confirmed_at || user.confirmed_at) &&
      buildAdminEmailAllowlist(process.env.ADMIN_EMAILS).includes(email)) return true;
  try {
    const { data, error } = await db.from('user_roles')
      .select('user_id,role,is_active').eq('user_id', authId)
      .eq('role', 'admin').eq('is_active', true).limit(1).maybeSingle();
    return !error && text(data?.user_id) === authId && text(data?.role).toLowerCase() === 'admin' && data?.is_active === true;
  } catch { return false; }
}

/** A saved paid capture with timestamp is required before a bookkeeping-only
 * repair. Repair never creates/captures a new provider payment. */
export function hasSavedPaidCapture(order: CaptureOrder) {
  return text(order.payment_status).toLowerCase() === 'paid' &&
    Boolean(text(order.provider_capture_id)) &&
    Boolean(text(order.paid_at)) && Number.isFinite(Date.parse(text(order.paid_at)));
}
