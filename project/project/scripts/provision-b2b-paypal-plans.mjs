import { createHash } from 'node:crypto';

const plans = [
  ['verified_pro', 1900], ['category_sponsor', 5900],
  ['pro_retailer', 2900], ['enterprise_retailer', 7900],
  ['re_agent', 4900], ['re_brokerage', 14900],
  ['auto_independent', 7900], ['auto_franchise', 19900],
];
const args = new Set(process.argv.slice(2));
const live = args.has('--live');
if ([...args].some(a => !['--apply', '--live'].includes(a))) throw new Error('Usage: node scripts/provision-b2b-paypal-plans.mjs [--apply] [--live]');
const mode = live ? 'LIVE' : 'SANDBOX';
const print = value => process.stdout.write(JSON.stringify(value, null, 2) + '\n');
if (!args.has('--apply')) {
  print({ mode, writes: false, expected_plans: Object.fromEntries(plans.map(([slug,cents]) =>
    [slug,{ amount_usd: (cents/100).toFixed(2), interval: 'MONTH' }])) });
} else {
  if (live && process.env.BEEZIO_CONFIRM_PAYPAL_LIVE_PLAN_WRITES !== 'yes')
    throw new Error('Set BEEZIO_CONFIRM_PAYPAL_LIVE_PLAN_WRITES=yes to create live catalog plans. This does not purchase a subscription.');
  const productId = process.env[`PAYPAL_B2B_${mode}_PRODUCT_ID`]?.trim();
  const clientId = process.env[`PAYPAL_${mode}_CLIENT_ID`]?.trim();
  const webSecret = process.env[`PAYPAL_${mode}_CLIENT_SECRET`]?.trim();
  if (!/^PROD-[A-Z0-9-]{5,70}$/.test(productId || '') || !clientId || !webSecret)
    throw new Error('A dedicated PayPal product ID and matching app credentials are required.');
  const base = live ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  const tokenResponse = await fetch(base + '/v1/oauth2/token', {
    method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(clientId + ':' + webSecret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials', signal: AbortSignal.timeout(12000),
  });
  if (!tokenResponse.ok) throw new Error(`PayPal authentication failed (${tokenResponse.status}).`);
  const { access_token: token } = await tokenResponse.json();
  if (!token) throw new Error('PayPal did not return an access token.');
  const request = async (url, options={}) => {
    const result = await fetch(base + url, { ...options, headers: { Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json', ...options.headers }, signal: AbortSignal.timeout(12000) });
    if (!result.ok) throw new Error(`PayPal catalog request failed (${result.status}). No subscription was purchased.`);
    return result.json();
  };
  await request('/v1/catalogs/products/' + encodeURIComponent(productId));
  const existing = [];
  for (let page = 1; page <= 25; page++) {
    const listed = await request('/v1/billing/plans?' + new URLSearchParams({
      product_id: productId, page_size: '20', page: String(page), total_required: 'true',
    }));
    if (!Array.isArray(listed.plans)) throw new Error('Unexpected PayPal plan list.');
    existing.push(...listed.plans);
    if (listed.plans.length < 20 || (Number.isInteger(listed.total_pages) && page >= listed.total_pages)) break;
    if (page === 25) throw new Error('Catalog too large to deduplicate reliably.');
  }
  function verify(details, cents) {
    const cycle = details?.billing_cycles?.[0];
    return details?.product_id === productId && details?.status === 'ACTIVE' && details?.billing_cycles?.length === 1 &&
      cycle.tenure_type === 'REGULAR' && cycle.total_cycles === 0 && cycle.frequency?.interval_unit === 'MONTH' &&
      cycle.frequency?.interval_count === 1 && cycle.pricing_scheme?.fixed_price?.currency_code === 'USD' &&
      Math.round(Number(cycle.pricing_scheme?.fixed_price?.value) * 100) === cents &&
      Number(details.payment_preferences?.setup_fee?.value ?? 0) === 0 && Number(details.taxes?.percentage ?? 0) === 0;
  }
  const ids = {};
  for (const [slug,cents] of plans) {
    const name = 'Beezio B2B v1: ' + slug;
    const matches = existing.filter(p => p.name === name);
    if (matches.length > 1) throw new Error('Resolve duplicate PayPal plans for ' + slug + ' before continuing.');
    let id = matches[0]?.id;
    if (!id) {
      const paypalRequestId = createHash('sha256').update(`b2b-plan:${productId}:${slug}:${cents}`).digest('hex').slice(0,32);
      const created = await request('/v1/billing/plans', {
        method: 'POST', headers: { 'PayPal-Request-Id': paypalRequestId },
        body: JSON.stringify({
          product_id: productId, name, status: 'ACTIVE', quantity_supported: false,
          billing_cycles: [{ frequency: { interval_unit: 'MONTH', interval_count: 1 }, tenure_type: 'REGULAR',
            sequence: 1, total_cycles: 0, pricing_scheme: { fixed_price: { value: (cents/100).toFixed(2), currency_code: 'USD' } } }],
          payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: 'CANCEL', payment_failure_threshold: 1 },
        }),
      });
      id = created.id;
    }
    if (typeof id !== 'string' || !/^P-[A-Z0-9]+$/.test(id) ||
        !verify(await request('/v1/billing/plans/' + id), cents))
      throw new Error('Existing plan is not an exact active monthly match for ' + slug + '. No plan was overwritten.');
    ids[slug] = id;
  }
  print({ variable: `PAYPAL_B2B_${mode}_PLAN_IDS`, plans: ids, purchases: 0 });
}
