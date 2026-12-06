type ShoppingItem = {
  productId: string;
  variantId?: string | null;
  price: number;
  quantity: number;
};

type ShoppingEvent = 'add_to_cart' | 'begin_checkout' | 'checkout_payment_started' | 'purchase' | 'checkout_sign_in_required';

export function trackShoppingEvent(
  event: ShoppingEvent,
  items: readonly ShoppingItem[],
  currency = 'USD',
  purchaseId?: string,
) {
  if (typeof window === 'undefined') return;
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== 'function' || items.length === 0) return;

  const analyticsItems = items.map(({ productId, variantId, price, quantity }) => ({
    item_id: productId,
    ...(variantId ? { item_variant: variantId } : {}),
    price,
    quantity,
  }));

  try {
    gtag('event', event, {
      currency: currency.toUpperCase(),
      value: Number(analyticsItems.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2)),
      items: analyticsItems,
      ...(event === 'checkout_payment_started' ? { payment_type: 'PayPal' } : {}),
      ...(purchaseId ? { transaction_id: purchaseId } : {}),
    });
  } catch {
    // Shopping should continue if analytics is unavailable.
  }
}

export function trackSpecialOutbound(offerId: string, city: string, state: string) {
  if (typeof window === 'undefined') return;
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  try {
    gtag?.('event', 'local_special_click', { offer_id: offerId, city, state });
  } catch {
    // Never interfere with the merchant link.
  }
}
