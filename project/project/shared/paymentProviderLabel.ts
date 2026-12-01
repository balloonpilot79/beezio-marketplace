export function paymentProviderLabel(provider: unknown): string | null {
  const code = typeof provider === 'string' ? provider.trim().toUpperCase() : '';
  if (code === 'PAYPAL') return 'PayPal';
  if (code === 'STRIPE') return 'Stripe';
  return code || null;
}
