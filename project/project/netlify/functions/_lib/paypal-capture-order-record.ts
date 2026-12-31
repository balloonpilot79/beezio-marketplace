// Order creation persists customer_email. Billing-only fields are not part
// of the orders schema and must not block capture before PayPal is contacted.
export async function loadPayPalCaptureOrder(db: any, providerOrderId: string) {
  const fields = ['id', 'buyer_id', 'provider_order_id', 'payment_provider', 'customer_email', 'seller_id', 'partner_id', 'influencer_id', 'currency', 'subtotal_listing', 'shipping_amount', 'tax_amount', 'total_charged', 'shipping_address', 'fulfillment_method', 'restaurant_window_reserved', 'status', 'payment_status', 'dispute_status', 'provider_capture_id', 'paid_at', 'marketplace_pricing_version'];
  const select = (columns: string[]) => db.from('orders').select(columns.join(',')).eq('provider_order_id', providerOrderId).maybeSingle();
  let selected = fields;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const result = await select(selected);
    const absent = ['payment_status', 'dispute_status', 'fulfillment_method', 'restaurant_window_reserved', 'marketplace_pricing_version'].find(field =>
      selected.includes(field) && String(result.error?.message || '').includes(field));
    if (!absent) return result;
    selected = selected.filter(field => field !== absent);
  }
  return select(selected);
}
