import { createHmac, timingSafeEqual } from 'node:crypto';
import { claimPlans } from '../../../shared/directoryClaim';
import { ClaimError } from './directoryClaims';

type PaidPlan = 'growth' | 'dominance';

const origin = 'https://beezio.co';

export function stripeDirectoryConfig() {
  const key = process.env.STRIPE_DIRECTORY_SECRET_KEY?.trim();
  const webhook = process.env.STRIPE_DIRECTORY_WEBHOOK_SECRET?.trim();
  const growth = process.env.STRIPE_DIRECTORY_GROWTH_PRICE_ID?.trim();
  const dominance = process.env.STRIPE_DIRECTORY_DOMINANCE_PRICE_ID?.trim();
  if (!key || !webhook || !growth || !dominance || growth === dominance ||
      ![growth, dominance].every(value => /^price_[A-Za-z0-9]+$/.test(value))) return;
  return { key, webhook, prices: { growth, dominance } };
}

type StripeConfig = NonNullable<ReturnType<typeof stripeDirectoryConfig>>;

export function verifyStripeDirectorySignature(raw: string, header: string, secret: string, now = Date.now()) {
  const pairs = header.split(',').map(pair => pair.trim().split('=', 2));
  const timestamp = pairs.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const digest = createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest();
  return pairs.some(([key, signature]) => key === 'v1' && /^[0-9a-f]{64}$/i.test(signature || '') &&
    timingSafeEqual(digest, Buffer.from(signature, 'hex')));
}

export async function stripeDirectoryRequest(config: StripeConfig, path: string, fields?: Record<string, string>, idempotency?: string) {
  const response = await fetch('https://api.stripe.com/v1/' + path, {
    method: fields ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + config.key,
      ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotency ? { 'Idempotency-Key': idempotency } : {}),
    },
    ...(fields ? { body: new URLSearchParams(fields) } : {}),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new ClaimError(502, 'Stripe could not open billing. Please try again shortly.');
  return response.json();
}

export async function directoryCheckout(config: StripeConfig, reservation: {
  owner_profile_id: string; checkout_id: string; checkout_expires_at: string;
  stripe_customer_id?: string | null;
}, claim: string, plan: PaidPlan, email: string) {
  const price = config.prices[plan];
  const verified = await stripeDirectoryRequest(config, 'prices/' + price);
  if (!verified.active || verified.currency !== 'usd' || verified.unit_amount !== claimPlans[plan].price * 100 ||
      verified.recurring?.interval !== 'month' || verified.recurring?.interval_count !== 1) {
    throw new ClaimError(503, 'This plan is temporarily unavailable.');
  }
  return stripeDirectoryRequest(config, 'checkout/sessions', {
    mode: 'subscription',
    'line_items[0][price]': price,
    'line_items[0][quantity]': '1',
    'subscription_data[metadata][beezio_directory_owner]': reservation.owner_profile_id,
    'subscription_data[metadata][beezio_directory_checkout]': reservation.checkout_id,
    success_url: `${origin}/business/claims?claim=${claim}&billing=returned`,
    cancel_url: `${origin}/business/claims?claim=${claim}`,
    expires_at: String(Math.floor(Date.parse(reservation.checkout_expires_at) / 1000)),
    ...(reservation.stripe_customer_id ? { customer: reservation.stripe_customer_id } : { customer_email: email }),
  }, 'beezio-directory-' + reservation.checkout_id);
}
