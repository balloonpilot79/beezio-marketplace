// Read-only production checks and a separate, opt-in sandbox capture workflow.
// Sandbox target must set BEEZIO_LOCAL_OFFERS_SANDBOX_DB_REF to its own Supabase project ref.
// Prepare uses LOCAL_OFFERS_ORDER_FILE (the checkout request JSON) and LOCAL_OFFERS_BUYER_TOKEN.
// Capture uses LOCAL_OFFERS_PAYPAL_ORDER and the same LOCAL_OFFERS_BUYER_TOKEN after manual PayPal sandbox approval.
// Verify uses LOCAL_OFFERS_ADMIN_TOKEN, LOCAL_OFFERS_BEEZIO_ORDER and LOCAL_OFFERS_EXPECTED_AFFILIATE_CENTS.
// Run verify with LOCAL_OFFERS_VERIFY_PHASE=fulfilled after confirming a service or redeeming all meals.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const mode = process.argv[2] || 'live-readonly';
const configuration = process.env;
const target = new URL(configuration.LOCAL_OFFERS_URL || 'https://beezio.co');
const base = target.origin;

async function request(path, { body, token, expectedStatus = 200 } = {}) {
  const response = await fetch(new URL(path, base), {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(response.status, expectedStatus, path + ' returned HTTP ' + response.status);
  return response.json();
}

function required(key) {
  assert(configuration[key], 'Set ' + key + ' for the isolated sandbox run.');
  return configuration[key];
}

const status = await request('/api/paypal/status');
assert.equal(status.ok, true, 'PayPal is unavailable');

if (mode === 'live-readonly') {
  const listing = await request('/api/public/marketplace/products?limit=12');
  const product = listing.products?.find(item => item.id && Number(item.price) > 0);
  assert(product, 'The ordinary marketplace returned no priced products');
  const details = await request('/api/public/product/get?id=' + encodeURIComponent(product.id));
  assert.equal(details.product?.id, product.id, 'The live marketplace product detail did not resolve');
  const deals = await request('/api/public/marketplace/products?view=direct-deals');
  assert(Array.isArray(deals.products), 'The public direct-deals feed did not resolve');
  const privateFields = /commission|payout|fee_summary|transaction_allocation/i;
  for (const product of [...listing.products, details.product, ...deals.products]) {
    assert(!Object.keys(product).some(field => privateFields.test(field)), 'A public marketplace response included internal payout fields');
  }
  await request('/api/public/marketplace/products?view=affiliate', { expectedStatus: 401 });
  const area = await request('/api/public/shopper-area');
  assert(area.area === null || /^[A-Z]{2}$/.test(area.area.state), 'Invalid shopper area response');
  for (const path of ['/services', '/restaurant-specials', '/deals', '/events', '/stores', '/orders/redeem-special']) {
    const response = await fetch(new URL(path, base), { redirect: 'error', signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200, path + ' failed');
    assert((await response.text()).includes('id="root"'), path + ' did not return the application');
  }
  await request('/.netlify/functions/service-bookings?mode=staff', { expectedStatus: 401 });
  console.log('Marketplace and product detail OK, local offer routes OK, staff access protected, PayPal mode ' + status.env);
} else {
  assert.notEqual(target.hostname, 'beezio.co', 'Sandbox commands refuse the production hostname');
  assert.notEqual(target.hostname, 'www.beezio.co', 'Sandbox commands refuse the production hostname');
  assert.equal(status.env, 'sandbox', 'Sandbox commands refuse live PayPal');
  assert.equal(status.localOffersIsolatedSandbox, true, 'Sandbox commands require an isolated Supabase project');

  if (mode === 'prepare') {
    const body = JSON.parse(await readFile(required('LOCAL_OFFERS_ORDER_FILE'), 'utf8'));
    assert(body.context?.affiliate_id, 'Supply a qualifying affiliate on the sandbox checkout fixture');
    const created = await request('/api/paypal/create-order', { body, token: required('LOCAL_OFFERS_BUYER_TOKEN') });
    assert(created.orderID && created.beezioOrderId, 'No PayPal sandbox order was created');
    const approval = new URL('https://www.sandbox.paypal.com/checkoutnow');
    approval.searchParams.set('token', created.orderID);
    console.log(JSON.stringify({ approval: approval.href, paypalOrder: created.orderID, beezioOrder: created.beezioOrderId }));
  } else if (mode === 'capture') {
    const result = await request('/api/paypal/capture-order', { body: { orderID: required('LOCAL_OFFERS_PAYPAL_ORDER') }, token: required('LOCAL_OFFERS_BUYER_TOKEN') });
    assert.equal(result.ok, true, 'PayPal sandbox capture did not finalize');
    console.log('PayPal sandbox capture finalized.');
  } else if (mode === 'verify') {
    const payload = await request('/api/order-details?id=' + encodeURIComponent(required('LOCAL_OFFERS_BEEZIO_ORDER')),
      { token: required('LOCAL_OFFERS_ADMIN_TOKEN') });
    const order = payload.order;
    assert.equal(order?.payment_status, 'paid');
    assert(order.fulfillment_method === 'service' || order.fulfillment_method === 'pickup',
      'Expected a booked service or local restaurant order');
    assert(order.fee_summary, 'The sandbox admin must have access to the payout records');
    const expected = Number(required('LOCAL_OFFERS_EXPECTED_AFFILIATE_CENTS'));
    assert(Number.isSafeInteger(expected) && expected > 0, 'Enter a positive expected affiliate credit in cents');
    assert.equal(Math.round(Number(order.fee_summary.affiliate_earnings) * 100), expected, 'Wrong affiliate credit');
    const hold = new Date(order.fee_summary.hold_release_at);
    assert(Number.isFinite(hold.getTime()), 'The payout release date is missing');
    if (configuration.LOCAL_OFFERS_VERIFY_PHASE === 'fulfilled') {
      assert(hold.getUTCFullYear() < 9999 && hold.getTime() > Date.now(), 'Fulfillment did not start the payout hold');
    } else {
      assert.equal(hold.getUTCFullYear(), 9999, 'The payout hold started before fulfillment');
    }
    console.log('Payment, affiliate credit, and fulfillment-dependent payout hold verified.');
  } else {
    throw new Error('Use live-readonly, prepare, capture, or verify.');
  }
}
