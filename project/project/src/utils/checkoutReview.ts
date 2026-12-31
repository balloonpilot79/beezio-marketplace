/** Read-only presentation and consent helpers. The backend remains the only authority
 * for fees, shipping, tax, currency, and payment availability. Never derive prices
 * or earnings here from an unapproved fee schedule. */
export type CheckoutQuote = {
  fingerprint: string;
  currency: string;
  shipping: number;
  tax: number;
  total: number;
  subtotal?: number;
  platformFee?: number;
  processing?: number;
};

export function checkoutPayPalConfigured(flag: unknown, provider: unknown) {
  return String(flag || '').trim().toLowerCase() === 'true' &&
    String(provider || 'paypal').trim().toLowerCase() === 'paypal';
}

export function checkoutPayPalRuntime(status: unknown) {
  if (!status || typeof status !== 'object') return null;
  const value = status as Record<string, unknown>;
  // A client ID by itself is not permission to start a payment.
  if (value.enabled !== true || value.ok !== true ||
      (value.env !== 'live' && value.env !== 'sandbox') ||
      typeof value.publicClientId !== 'string' || !value.publicClientId.trim()) return null;
  return { clientId: value.publicClientId.trim(), env: value.env as 'live' | 'sandbox' };
}

const cents = (dollars: unknown): number | null => {
  if (typeof dollars !== 'number' || !Number.isFinite(dollars) || dollars < 0) return null;
  const value = Math.round(dollars * 100);
  return Number.isSafeInteger(value) && Math.abs(value / 100 - dollars) < 0.000001 ? value : null;
};

export function readServerCheckoutQuote(raw: unknown, expectedCurrency: string, fingerprint: string): CheckoutQuote | null {
  if (!raw || typeof raw !== 'object' || !fingerprint) return null;
  const q = raw as Record<string, unknown>;
  const currency = String(q.currency || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || currency !== expectedCurrency.trim().toUpperCase()) return null;
  const shipping = cents(q.shipping), tax = cents(q.tax), total = cents(q.total);
  if (shipping === null || tax === null || total === null || total <= 0 || shipping + tax > total) return null;
  const result: CheckoutQuote = { fingerprint, currency, shipping: shipping / 100, tax: tax / 100, total: total / 100 };
  // Some legacy quotes do not separate fees. Do not invent a breakdown or treat
  // the listed price as a second fee. If any breakdown field is present, all must
  // be valid and sum exactly to the provider total.
  if (['subtotal', 'platform_fee', 'processing'].some(key => Object.prototype.hasOwnProperty.call(q, key))) {
    const subtotal = cents(q.subtotal), platformFee = cents(q.platform_fee), processing = cents(q.processing);
    if (subtotal === null || platformFee === null || processing === null ||
        subtotal + platformFee + processing + shipping + tax !== total) return null;
    return { ...result, subtotal: subtotal / 100, platformFee: platformFee / 100, processing: processing / 100 };
  }
  return result;
}

/** Consent belongs to the exact displayed quote, not just the cart ID. A
 * replacement quote, edited cart or changed fulfillment must be reviewed again. */
export function isCheckoutQuoteAccepted(
  quote: CheckoutQuote | null,
  accepted: CheckoutQuote | null,
  fingerprint: string
): boolean {
  return Boolean(quote && accepted === quote && quote.fingerprint === fingerprint);
}

/** Only a matching, authenticated paid PayPal order readback permits completion. */
export function isVerifiedPayPalOrder(payload: unknown, orderId: string, providerOrderId: string): boolean {
  if (!payload || typeof payload !== 'object' || !orderId || !providerOrderId) return false;
  const order = (payload as { order?: Record<string, unknown> }).order;
  return Boolean(order && order.id === orderId && order.provider_order_id === providerOrderId &&
    String(order.payment_provider || '').trim().toLowerCase() === 'paypal' &&
    String(order.payment_status || '').trim().toLowerCase() === 'paid');
}
