import type { Handler } from '@netlify/functions';
import { createSupabaseAdmin } from './_lib/supabase';
import { requireAdmin } from './_lib/auth';
import { notifyDisputeParties } from './_lib/dispute-alerts';
import { writeAuditLog } from './_lib/audit';
import { json, assertPost, parseJson } from './_lib/http';
import { getPayPalAccessToken, getPayPalBaseUrl } from './_lib/paypal';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Body = {
  orderId?: string;
  providerCaptureId?: string;
  providerOrderId?: string;
  paymentIntentId?: string;
  referenceId?: string;
  reason?: string;
  amount?: number;
};

const normalize = (value: unknown) => String(value || '').trim();
const isUuid = (value: string) => UUID_REGEX.test(value);
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const logAccountRefundHistory = async (
  supabaseAdmin: any,
  params: {
    order: any;
    actorProfileId: string | null;
    refundId: string | null;
    amount?: number;
    reason: string;
  }
) => {
  const rows = [
    {
      subject_profile_id: normalize(params.order?.buyer_id),
      subject_role: 'buyer',
      counterparty_profile_id: normalize(params.order?.seller_id) || null,
      counterparty_role: normalize(params.order?.seller_id) ? 'seller' : null,
    },
    {
      subject_profile_id: normalize(params.order?.seller_id),
      subject_role: 'seller',
      counterparty_profile_id: normalize(params.order?.buyer_id) || null,
      counterparty_role: normalize(params.order?.buyer_id) ? 'buyer' : null,
    },
  ].filter((row) => row.subject_profile_id);

  if (!rows.length) return;

  await supabaseAdmin.from('account_refund_history').insert(
    rows.map((row) => ({
      order_id: String(params.order.id),
      order_number: normalize(params.order?.order_number) || null,
      subject_profile_id: row.subject_profile_id,
      subject_role: row.subject_role,
      counterparty_profile_id: row.counterparty_profile_id,
      counterparty_role: row.counterparty_role,
      actor_profile_id: params.actorProfileId || null,
      refund_id: params.refundId,
      refund_amount: Number.isFinite(params.amount) && Number(params.amount) > 0 ? roundMoney(Number(params.amount)) : null,
      currency: normalize(params.order?.currency) || 'USD',
      refund_reason: params.reason,
      provider_order_id: normalize(params.order?.provider_order_id) || null,
      provider_capture_id: normalize(params.order?.provider_capture_id) || null,
      payment_status_before: normalize(params.order?.payment_status) || null,
      order_status_before: normalize(params.order?.status) || null,
      metadata: {
        source: 'admin_refund',
        total_charged: Number(params.order?.total_charged || 0) || null,
      },
    }))
  );
};

const holdOrderPayoutsForRefund = async (supabaseAdmin: any, orderId: string) => {
  const nowIso = new Date().toISOString();
  const { error: orderError } = await supabaseAdmin.from('orders')
    .update({ dispute_status: 'OPEN', updated_at: nowIso } as any).eq('id', orderId);
  if (orderError) throw orderError;
  for (const table of ['payout_ledger', 'payout_snapshots']) {
    const { error } = await supabaseAdmin.from(table)
      .update({ status: 'ON_HOLD_DISPUTE', updated_at: nowIso } as any)
      .eq('order_id', orderId).in('status', ['PENDING_HOLD', 'READY_TO_PAY']);
    if (error) throw error;
  }
  const { error: moneyError } = await supabaseAdmin.from('order_money_ledger')
    .update({ status: 'on_hold_dispute', updated_at: nowIso } as any)
    .eq('order_id', orderId).in('status', ['held', 'ready']);
  if (moneyError) throw moneyError;
};

const cancelOrderPayoutsForRefund = async (supabaseAdmin: any, orderId: string, providerCaptureId: string) => {
  const nowIso = new Date().toISOString();

  await supabaseAdmin
    .from('orders')
    .update({
      status: 'refunded',
      payment_status: 'refunded',
      dispute_status: 'LOST',
      updated_at: nowIso,
    } as any)
    .eq('id', orderId);

  await supabaseAdmin
    .from('payout_ledger')
    .update({ status: 'CANCELED', updated_at: nowIso } as any)
    .eq('order_id', orderId)
    .in('status', ['PENDING_HOLD', 'READY_TO_PAY', 'ON_HOLD_DISPUTE']);

  await supabaseAdmin
    .from('payout_snapshots')
    .update({ status: 'CANCELED', updated_at: nowIso } as any)
    .eq('order_id', orderId)
    .in('status', ['PENDING_HOLD', 'READY_TO_PAY', 'ON_HOLD_DISPUTE']);

  try {
    const { error: reversalError } = await supabaseAdmin.rpc('record_order_money_ledger_reversal', {
      p_order_id: orderId,
      p_reason: 'refund',
      p_provider_capture_id: providerCaptureId,
    });
    if (reversalError) throw reversalError;
  } catch {
    await supabaseAdmin
      .from('order_money_ledger')
      .update({ status: 'cancelled', updated_at: nowIso } as any)
      .eq('order_id', orderId)
      .in('status', ['held', 'ready', 'tracked', 'on_hold_dispute']);
  }
};

const refundPayPalCapture = async (params: {
  captureId: string;
  currency: string;
  amount?: number;
  note?: string;
  requestId: string;
}) => {
  const accessToken = await getPayPalAccessToken();
  const baseUrl = await getPayPalBaseUrl();

  const body: Record<string, unknown> = {};
  if (Number.isFinite(params.amount) && Number(params.amount) > 0) {
    body.amount = {
      currency_code: String(params.currency || 'USD').toUpperCase(),
      value: roundMoney(Number(params.amount)).toFixed(2),
    };
  }
  if (params.note) body.note_to_payer = String(params.note).slice(0, 255);

  const res = await fetch(`${baseUrl}/v2/payments/captures/${encodeURIComponent(params.captureId)}/refund`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': params.requestId,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(String((data as any)?.details?.[0]?.description || (data as any)?.message || 'PayPal refund failed'));
  }

  return {
    refundId: normalize((data as any)?.id) || null,
    status: normalize((data as any)?.status) || null,
  };
};

export const handler: Handler = async (event) => {
  try {
    assertPost(event.httpMethod);

    // Refunds move real money. Buyers can request a dispute, never execute a refund.
    let admin: { userId: string; profileId: string };
    try {
      admin = await requireAdmin(event as any);
    } catch (error: any) {
      return json(Number(error?.statusCode) === 401 ? 401 : 403, { error: 'Admin approval required to issue refunds.' });
    }

    const body = parseJson<Body>(event.body);
    const candidateIds = [
      normalize(body?.orderId),
      normalize(body?.providerCaptureId),
      normalize(body?.providerOrderId),
      normalize(body?.referenceId),
      normalize(body?.paymentIntentId),
    ].filter(Boolean);
    if (!candidateIds.length) return json(400, { error: 'referenceId required' });

    const hasExplicitAmount = body?.amount !== undefined && body?.amount !== null;
    const refundAmount = hasExplicitAmount ? body.amount : undefined;
    if (refundAmount !== undefined && (
      !Number.isFinite(refundAmount) || refundAmount <= 0 ||
      refundAmount !== roundMoney(refundAmount)
    )) {
      return json(400, { error: 'Enter a positive refund amount with no more than two decimal places.' });
    }
    const supabaseAdmin = createSupabaseAdmin();

    const profileId = admin.profileId || admin.userId;
    const selectOrder = async (column: 'id' | 'provider_capture_id' | 'provider_order_id', value: string) =>
      await supabaseAdmin
        .from('orders')
        .select('id, order_number, user_id, buyer_id, seller_id, provider_order_id, provider_capture_id, payment_status, status, currency, total_charged')
        .eq(column, value)
        .maybeSingle();

    let orderLookup: any = { data: null, error: null };
    for (const candidateId of candidateIds) {
      if (!orderLookup.data && isUuid(candidateId)) orderLookup = await selectOrder('id', candidateId);
      if (!orderLookup.data) orderLookup = await selectOrder('provider_capture_id', candidateId);
      if (!orderLookup.data) orderLookup = await selectOrder('provider_order_id', candidateId);
      if (orderLookup.data) break;
    }

    const order = orderLookup.data as any;
    if (!order?.id) return json(404, { error: 'Order not found' });

    if (/refund|cancel/i.test(normalize(order?.payment_status)) ||
        /refund|cancel/i.test(normalize(order?.status))) {
      return json(409, { error: 'Order has already been refunded or canceled.', code: 'ALREADY_REFUNDED' });
    }

    const providerCaptureId = normalize(order?.provider_capture_id);
    if (!providerCaptureId) return json(400, { error: 'Order is missing a PayPal capture reference' });
    const totalCharged = roundMoney(Number(order?.total_charged || 0));
    if (refundAmount !== undefined && refundAmount > 0) {
      if (!(totalCharged > 0)) {
        return json(409, {
          error: 'The frozen order total is unavailable, so this refund cannot be calculated safely.',
          code: 'REFUND_TOTAL_UNAVAILABLE',
        });
      }
      if (Math.round(refundAmount * 100) > Math.round(totalCharged * 100)) {
        return json(400, { error: 'Refund amount cannot exceed the captured customer total.' });
      }
      if (Math.round(refundAmount * 100) < Math.round(totalCharged * 100)) {
        return json(409, {
          error: 'Partial refunds are paused until proportional payout reversals are enabled. Issue a full refund or resolve this order manually.',
          code: 'PARTIAL_REFUND_REQUIRES_PROPORTIONAL_REVERSAL',
        });
      }
    }

    // Protect this order before asking PayPal to move funds. This is not an approval
    // for unrelated orders and cannot shorten the normal 14-day payout hold.
    await holdOrderPayoutsForRefund(supabaseAdmin, String(order.id));
    const refund = await refundPayPalCapture({
      captureId: providerCaptureId,
      currency: normalize(order?.currency) || 'USD',
      amount: undefined, // full refund: same PayPal request body as the dispute resolution path
      note: 'Beezio order refund',
      requestId: 'bzo-r-' + String(order.id).replace(/-/g, ''),
    });

    const paypalStatus = normalize(refund.status).toUpperCase();
    if (paypalStatus === 'PENDING') {
      const { error: pendingError } = await supabaseAdmin.from('orders')
        .update({ payment_status: 'refund_pending', dispute_status: 'OPEN', updated_at: new Date().toISOString() } as any)
        .eq('id', String(order.id)).not('payment_status', 'in', '(refunded,canceled,cancelled)');
      if (pendingError) throw pendingError;
      return json(202, {
        ok: true, action: 'refund_pending', refundId: refund.refundId, provider: 'paypal',
        message: 'Refund submitted to PayPal; payouts remain on hold until refund completion.',
      });
    }
    if (paypalStatus !== 'COMPLETED' || !refund.refundId) {
      return json(502, {
        error: 'PayPal did not confirm completion. The order and related payouts remain on hold.',
        code: 'PAYPAL_REFUND_NOT_COMPLETED',
        provider_status: paypalStatus || 'UNKNOWN',
      });
    }

    await cancelOrderPayoutsForRefund(supabaseAdmin, String(order.id), providerCaptureId);

    try {
      await logAccountRefundHistory(supabaseAdmin, {
        order,
        actorProfileId: profileId,
        refundId: refund.refundId,
        amount: refundAmount,
        reason: normalize(body?.reason) || 'Refund issued',
      });
    } catch {
      // Best-effort.
    }

    const { data: disputesToResolve } = await supabaseAdmin.from('disputes')
      .select('id').eq('order_id', String(order.id))
      .in('status', ['open', 'investigating', 'awaiting_response']);

    try {
      await supabaseAdmin
        .from('disputes')
        .update({
          status: 'resolved',
          resolution_type: 'refund_full',
          resolution: normalize(body?.reason) || 'Refund issued',
          refund_amount: refundAmount !== undefined && refundAmount > 0 ? roundMoney(refundAmount) : null,
          resolved_at: new Date().toISOString(),
          resolved_by: profileId,
          updated_at: new Date().toISOString(),
        } as any)
        .eq('order_id', String(order.id))
        .in('status', ['open', 'investigating', 'awaiting_response']);
    } catch {
      // Best-effort.
    }

    for (const dispute of disputesToResolve || []) {
      try {
        await notifyDisputeParties(supabaseAdmin, {
          disputeId: String(dispute.id), event: 'resolved', actorId: admin.userId, resolutionType: 'refund_full',
        });
      } catch (error) {
        console.error('Refund recorded but dispute alert failed:', error);
      }
    }

    await writeAuditLog({
      supabaseAdmin,
      actor_user_id: profileId || admin.userId,
      action: 'refund_issued',
      entity_type: 'order',
      entity_id: String(order.id),
      details: {
        refund_id: refund.refundId,
        refund_amount: refundAmount !== undefined && refundAmount > 0 ? roundMoney(refundAmount) : null,
        currency: normalize(order?.currency) || 'USD',
        buyer_id: normalize(order?.buyer_id) || null,
        seller_id: normalize(order?.seller_id) || null,
        provider_order_id: normalize(order?.provider_order_id) || null,
        provider_capture_id: providerCaptureId,
      },
    });

    return json(200, { ok: true, action: 'refund', refundId: refund.refundId, provider: 'paypal' });
  } catch (e: any) {
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
};

export default handler;
