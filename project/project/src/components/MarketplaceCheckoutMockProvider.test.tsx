/**
 * Isolated consumer integration tests. No actual PayPal SDK, provider requests,
 * database, credentials, browser login, or real money. All fetch calls are
 * intercepted; any route other than the explicit fixtures is an error.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CheckoutForm from './CheckoutForm';
import MarketplaceCheckoutReview from './MarketplaceCheckoutReview';

const fixture = vi.hoisted(() => ({
  item: { id: 'cart-line', productId: '11111111-1111-4111-8111-111111111111', title: 'Fixture item', price: 20, quantity: 1, sellerId: '22222222-2222-4222-8222-222222222222', currency: 'USD', shippingCost: 4 },
  items: [] as any[],
  user: { id: '33333333-3333-4333-8333-333333333333', email: 'fixture@example.test', user_metadata: {} },
  profile: { full_name: 'Fixture Buyer', street_address: '100 Fixture Avenue', city: 'Fixture City', state: 'IA', zip_code: '50000' },
  clearCart: vi.fn(),
  setShippingOption: vi.fn(),
  clearReferral: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock('../contexts/CartContext', () => ({
  useCart: () => ({
    items: fixture.items, shippingOption: null, setShippingOption: fixture.setShippingOption,
    clearCart: fixture.clearCart, getShippingTotal: () => 4,
  }),
}));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: fixture.user, profile: fixture.profile }) }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getSession: fixture.getSession } } }));
vi.mock('../lib/shoppingAnalytics', () => ({ trackShoppingEvent: vi.fn() }));
vi.mock('../services/shippingService', () => ({ getCheckoutShippingQuote: vi.fn() }));
vi.mock('../utils/referralTracking', () => ({ clearReferralData: fixture.clearReferral, getReferralAttribution: () => ({ type: null, id: null }) }));

const providerId = 'FIXTURE-PAYPAL-ORDER';
const orderId = '44444444-4444-4444-8444-444444444444';
const quoteShipping = { subtotal: 20, platform_fee: 3, processing: 1.62, shipping: 4, tax: 1.38, total: 30, currency: 'USD' };
const quotePickup = { ...quoteShipping, shipping: 0, total: 26 };
type FixtureResponse = { status: number; data: unknown };
type Call = { route: string; method: string; authorization?: string | null; body?: any };
let creates: FixtureResponse[] = [];
let captures: FixtureResponse[] = [];
let details: FixtureResponse[] = [];
let calls: Call[] = [];
let storage: Map<string, string>;
let location: { origin: string; href: string };
let mounted: ReactTestRenderer | null;
let sdkClick: (() => Promise<void>) | null;
let approval: ((data: { orderId: string }) => Promise<void>) | null;
let eligibleCards: boolean;
let onSuccess: ReturnType<typeof vi.fn>;
let onError: ReturnType<typeof vi.fn>;
let sdkStart: ReturnType<typeof vi.fn>;
let cardSubmit: ReturnType<typeof vi.fn>;
let createSdk: ReturnType<typeof vi.fn>;

const result = (status: number, data: unknown): FixtureResponse => ({ status, data });
const quoteResult = (q = quoteShipping) => result(409, { code: 'REVIEW_MARKETPLACE_TOTAL', quote: q });
const created = () => result(200, { orderID: providerId });
const captured = () => result(200, { ok: true, order_id: orderId, provider_order_id: providerId });
const readback = (status = 'paid') => result(200, { order: { id: orderId, provider_order_id: providerId, payment_provider: 'paypal', payment_status: status } });

const callsTo = (route: string) => calls.filter(call => call.route === route);
const bodyText = () => JSON.stringify(mounted!.toJSON());
const consent = () => mounted!.root.findByType(MarketplaceCheckoutReview).findByType('input');

beforeEach(() => {
  vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true');
  vi.stubEnv('VITE_PAYMENT_PROVIDER', 'paypal');
  vi.stubEnv('VITE_SHOW_PAYPAL_DIAGNOSTICS', 'false');
  fixture.items = [{ ...fixture.item }];
  fixture.getSession.mockResolvedValue({ data: { session: { access_token: 'fixture-not-a-credential' } } });
  creates = []; captures = []; details = []; calls = [];
  storage = new Map();
  location = { origin: 'https://checkout-fixture.invalid', href: '' };
  mounted = null; sdkClick = null; approval = null; eligibleCards = false;
  onSuccess = vi.fn(); onError = vi.fn();
  sdkStart = vi.fn(async (_options, orderPromise) => { await orderPromise; });
  cardSubmit = vi.fn(async (id) => ({ state: 'succeeded', data: { orderId: id } }));
  createSdk = vi.fn(async () => ({
    findEligibleMethods: async () => ({ isEligible: (method: string) => method === 'paypal' || (method === 'advanced_cards' && eligibleCards) }),
    createPayPalOneTimePaymentSession: (options: any) => { approval = options.onApprove; return { start: sdkStart }; },
    createCardFieldsOneTimePaymentSession: () => ({
      createCardFieldsComponent: (_options: any) => ({}),
      submit: cardSubmit,
      close: vi.fn(),
      destroy: vi.fn(),
    }),
  }));
  vi.stubGlobal('window', { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn(), location, paypal: { createInstance: createSdk } });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal('document', {
    getElementById: (id: string) => id === 'paypal-web-sdk-v6-core-sandbox' ? {} : null,
    createElement: (element: string) => {
      if (element !== 'paypal-button') throw new Error('Unexpected DOM fixture element: ' + element);
      return {
        setAttribute: vi.fn(),
        addEventListener: (name: string, callback: () => Promise<void>) => { if (name === 'click') sdkClick = callback; },
        removeEventListener: vi.fn(),
      };
    },
  });
  vi.stubGlobal('fetch', vi.fn(async (route: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    const auth = new Headers(init?.headers).get('authorization');
    calls.push({ route, method, ...(auth ? { authorization: auth } : {}), ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    let response: FixtureResponse | undefined;
    if (route === '/api/paypal/status' && method === 'GET') response = result(200, { enabled: true, ok: true, env: 'sandbox', publicClientId: 'fixture-public-id' });
    else if (route === '/api/paypal/client-token' && method === 'GET') response = result(200, { clientToken: 'fixture-not-a-credential' });
    else if (route === '/api/paypal/create-order' && method === 'POST') response = creates.shift();
    else if (route === '/api/paypal/capture-order' && method === 'POST') response = captures.shift();
    else if (route === '/api/order-details?providerOrderId=' + providerId && method === 'GET') response = details.shift();
    if (!response) throw new Error('Unconfigured fixture network route: ' + route);
    return { ok: response.status >= 200 && response.status < 300, status: response.status, json: async () => response!.data } as Response;
  }));
});

afterEach(() => {
  if (mounted) act(() => mounted!.unmount());
  mounted = null;
  vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks();
});

async function mount(props: Partial<React.ComponentProps<typeof CheckoutForm>> = {}) {
  await act(async () => {
    mounted = create(<CheckoutForm amount={25.68} onSuccess={onSuccess} onError={onError} {...props} />, {
      createNodeMock: element => element.type === 'form'
        ? { reportValidity: vi.fn() }
        : { innerHTML: '', appendChild: vi.fn() },
    });
  });
  expect(createSdk).toHaveBeenCalledTimes(1);
  expect(sdkClick).toBeTypeOf('function');
  expect(calls.map(call => call.route)).toEqual(['/api/paypal/status', '/api/paypal/client-token']);
}

async function walletClick() { await act(async () => { await sdkClick!(); }); }
async function approveQuote() { await act(async () => { consent().props.onChange({ target: { checked: true } }); }); }
async function providerApprove() { await act(async () => { await approval!({ orderId: providerId }); }); }

describe('actual CheckoutForm with strictly synthetic PayPal SDK/network', () => {
  it('wallet waits for explicit quote consent, then confirms only after exact paid readback', async () => {
    creates.push(quoteResult(), created());
    captures.push(captured()); details.push(readback());
    await mount();
    await walletClick();
    expect(bodyText()).toContain('Total to approve');
    expect(bodyText()).toContain('$30.00');
    expect(consent().props.checked).toBe(false);
    expect(callsTo('/api/paypal/create-order')).toHaveLength(1);
    expect(callsTo('/api/paypal/create-order')[0].body.cart.reviewed_order_total).toBeUndefined();
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(0);
    // Deliberately invoke the fake SDK handler even though its DOM is hidden:
    // the handler must independently reject an unaccepted quote.
    await walletClick();
    expect(callsTo('/api/paypal/create-order')).toHaveLength(1);
    expect(fixture.clearCart).not.toHaveBeenCalled();

    await approveQuote();
    await walletClick();
    expect(callsTo('/api/paypal/create-order')).toHaveLength(2);
    expect(callsTo('/api/paypal/create-order')[1].body.cart).toMatchObject({ reviewed_order_total: 30, shipping_amount: 4, tax_amount: 1.38 });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(0);

    await providerApprove();
    expect(callsTo('/api/paypal/capture-order')).toEqual([{ route: '/api/paypal/capture-order', method: 'POST', authorization: 'Bearer fixture-not-a-credential', body: { orderID: providerId } }]);
    expect(callsTo('/api/paypal/create-order').every(call => call.authorization === 'Bearer fixture-not-a-credential')).toBe(true);
    expect(callsTo('/api/order-details?providerOrderId=' + providerId)).toHaveLength(1);
    expect(fixture.clearCart).toHaveBeenCalledTimes(1);
    expect(fixture.clearReferral).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith(orderId);
    expect(storage.has('beezio-pending-paypal-payment')).toBe(false);
    expect(location.href).toBe('/order-confirmation?order=' + orderId + '&review=1');
    expect(creates).toHaveLength(0);
  });

  it('edited address discards old consent and requires a fresh server quote', async () => {
    creates.push(quoteResult(), quoteResult());
    await mount();
    await walletClick();
    await approveQuote();
    expect(consent().props.checked).toBe(true);
    await act(async () => { mounted!.root.findByProps({ id: 'checkout-address-line1' }).props.onChange({ target: { value: '200 Fixture Avenue' } }); });
    expect(mounted!.root.findByType(MarketplaceCheckoutReview).findAllByType('input')).toHaveLength(0);
    await walletClick();
    expect(callsTo('/api/paypal/create-order')).toHaveLength(2);
    expect(callsTo('/api/paypal/create-order')[1].body.cart.reviewed_order_total).toBeUndefined();
    expect(callsTo('/api/paypal/create-order')[1].body.shipping_info.address).toBe('200 Fixture Avenue');
    expect(consent().props.checked).toBe(false);
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(0);
  });

  it('rejects an invalid server amount and never offers consent for it', async () => {
    creates.push(quoteResult({ ...quoteShipping, total: 999 }));
    await mount();
    await walletClick();
    expect(bodyText()).toContain('could not verify the order breakdown');
    expect(mounted!.root.findByType(MarketplaceCheckoutReview).findAllByType('input')).toHaveLength(0);
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('blocks mixed sellers before any provider order creation', async () => {
    fixture.items = [{ ...fixture.item }, { ...fixture.item, id: 'other-cart-line', sellerId: '55555555-5555-4555-8555-555555555555' }];
    await mount();
    await walletClick();
    expect(bodyText()).toContain('multiple sellers');
    expect(callsTo('/api/paypal/create-order')).toHaveLength(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('local pickup submits no shipping address or delivery charge', async () => {
    creates.push(quoteResult(quotePickup));
    await mount({ localPickup: true, amount: 21.4 });
    await walletClick();
    const payload = callsTo('/api/paypal/create-order')[0].body;
    expect(payload.fulfillment_method).toBe('pickup');
    expect(payload.shipping_info).toBeNull();
    expect(payload.shipping_option).toBeNull();
    expect(payload.cart.shipping_amount).toBe(0);
    expect(bodyText()).toContain('Shipping (not required)');
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(0);
  });

  it('a provider capture without matching paid order does not clear cart and exposes same-order retry', async () => {
    creates.push(quoteResult(), created());
    captures.push(captured(), captured());
    details.push(readback('pending'), readback());
    await mount();
    await walletClick();
    await approveQuote();
    await walletClick();
    let verificationError: unknown;
    await act(async () => { try { await approval!({ orderId: providerId }); } catch (error) { verificationError = error; } });
    expect(verificationError).toMatchObject({ message: expect.stringContaining('Order verification is incomplete') });
    expect(fixture.clearCart).not.toHaveBeenCalled();
    expect(fixture.clearReferral).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(storage.get('beezio-pending-paypal-payment')).toBe(providerId);
    expect(bodyText()).toContain('Check existing payment');
    await act(async () => {
      mounted!.root.findAllByType('button').find(b => b.props.children === 'Check existing payment')!.props.onClick();
    });
    expect(callsTo('/api/paypal/create-order')).toHaveLength(2);
    expect(callsTo('/api/paypal/capture-order').map(v => v.body.orderID)).toEqual([providerId, providerId]);
    expect(fixture.clearCart).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('eligible hosted-card path uses same quote and capture verification', async () => {
    eligibleCards = true;
    creates.push(quoteResult(), created());
    captures.push(captured()); details.push(readback());
    await mount();
    const findCard = () => mounted!.root.findAllByType('button').find(b => b.props.children === 'Pay with card')!;
    expect(findCard()).toBeDefined();
    expect(findCard().props.disabled).toBe(false);
    await act(async () => { await findCard().props.onClick(); });
    expect(cardSubmit).not.toHaveBeenCalled();
    expect(mounted!.root.findAllByType('button').find(b => b.props.children === 'Confirm reviewed total first')?.props.disabled).toBe(true);
    await approveQuote();
    await act(async () => { await findCard().props.onClick(); });
    expect(callsTo('/api/paypal/create-order')[1].body).toMatchObject({ payment_method: 'card', cart: { reviewed_order_total: 30 } });
    expect(cardSubmit).toHaveBeenCalledTimes(1);
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(1);
    expect(fixture.clearCart).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledWith(orderId);
  });
  it('missing authenticated buyer session blocks capture and keeps the original reference', async () => {
    creates.push(quoteResult(), created());
    await mount();
    await walletClick();
    await approveQuote();
    await walletClick();
    fixture.getSession.mockResolvedValueOnce({ data: { session: null } });
    let denied: unknown;
    await act(async () => { try { await approval!({ orderId: providerId }); } catch (error) { denied = error; } });
    expect(denied).toMatchObject({ message: expect.stringContaining('Sign in to verify this payment') });
    expect(storage.get('beezio-pending-paypal-payment')).toBe(providerId);
    expect(callsTo('/api/paypal/capture-order')).toHaveLength(0);
    expect(fixture.clearCart).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

});
