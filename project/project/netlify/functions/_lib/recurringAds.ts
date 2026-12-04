import { directoryPayPalApi } from './directoryPayPal';
import { getPayPalCredentialsForEnv } from './paypal';

export type AdsRequest = Awaited<ReturnType<typeof directoryPayPalApi>>;

export function recurringAdsConfig() {
  const planId = process.env.PAYPAL_RECURRING_AD_PLAN_ID?.trim() || '';
  const webhookId = process.env.PAYPAL_RECURRING_AD_WEBHOOK_ID?.trim() || '';
  const price = Number(process.env.PAYPAL_RECURRING_AD_PRICE_CENTS);
  const credentials = getPayPalCredentialsForEnv('live');
  if (!/^P-[A-Z0-9]+$/.test(planId) || !webhookId || !credentials.clientId || !credentials.secret ||
      !Number.isSafeInteger(price) || price < 100 || price > 1000000) return null;
  return { planId, webhookId, price, credentials };
}

export function adsCheckoutEnabled() {
  return process.env.PAYPAL_RECURRING_AD_CHECKOUT_ENABLED === 'true';
}

export function adsPayoutsEnabled() {
  return process.env.PAYPAL_RECURRING_AD_PAYOUTS_ENABLED === 'true';
}

export function moneyCents(currency: unknown, amount: unknown) {
  if (currency !== 'USD' || typeof amount !== 'string' || !/^\d{1,7}(\.\d{1,2})?$/.test(amount)) return null;
  return Math.round(Number(amount) * 100);
}

export function matchesAdPlan(plan: any, planId: string, price: number) {
  const cycle = plan?.billing_cycles?.[0];
  const fixed = cycle?.pricing_scheme?.fixed_price;
  return plan?.id === planId && plan.status === 'ACTIVE' &&
    plan.billing_cycles?.length === 1 && cycle.tenure_type === 'REGULAR' && cycle.total_cycles === 0 &&
    cycle.frequency?.interval_unit === 'MONTH' && cycle.frequency?.interval_count === 1 &&
    moneyCents(fixed?.currency_code, fixed?.value) === price &&
    Number(plan.payment_preferences?.setup_fee?.value ?? 0) === 0 &&
    Number(plan.taxes?.percentage ?? 0) === 0;
}

export function originalAdSaleId(resource: any) {
  const id = resource?.sale_id || resource?.links?.find((link: any) =>
    link?.rel === 'sale' || link?.rel === 'up' && /\/payments\/sale\//.test(link.href || '')
  )?.href?.split('/')?.pop();
  return typeof id === 'string' && /^[A-Z0-9-]{8,80}$/i.test(id) ? id : null;
}
