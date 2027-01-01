import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarketplaceCheckoutReview from './MarketplaceCheckoutReview';
import CheckoutForm from './CheckoutForm';
import PaymentForm from './PaymentForm';
import CheckoutSuccessPage from '../pages/CheckoutSuccessPage';
import { MemoryRouter } from 'react-router-dom';
import {
  checkoutPayPalConfigured,
  checkoutPayPalRuntime,
  isCheckoutQuoteAccepted,
  isVerifiedPayPalOrder,
  readServerCheckoutQuote,
} from '../utils/checkoutReview';

const fixture = vi.hoisted(() => ({
  items: [{ id: 'item', productId: 'item', title: 'Bowl', price: 20, quantity: 1, sellerId: 'seller', currency: 'USD', shippingCost: 4 }],
  user: { id: 'buyer', email: 'buyer@example.test', user_metadata: {} },
  profile: { full_name: 'Test Buyer', street_address: '123 Test Rd', city: 'Test City', state: 'IA', zip_code: '50000' },
  setShippingOption: vi.fn(),
  addToCart: vi.fn(),
  clearCart: vi.fn(),
  getSession: vi.fn(),
}));
vi.mock('../contexts/CartContext', () => ({
  useCart: () => ({
    items: fixture.items, isCartHydrated: true, shippingOption: null, setShippingOption: fixture.setShippingOption,
    clearCart: fixture.clearCart, addToCart: fixture.addToCart, getTotalPrice: () => 20, getShippingTotal: () => 4,
  }),
}));
vi.mock('../contexts/AuthContextMultiRole', () => ({
  useAuth: () => ({ user: fixture.user, profile: fixture.profile }),
}));
vi.mock('../contexts/GlobalContext', () => ({ useGlobal: () => ({ currency: 'USD' }) }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getSession: fixture.getSession } } }));
vi.mock('../lib/shoppingAnalytics', () => ({ trackShoppingEvent: vi.fn() }));
vi.mock('../services/shippingService', () => ({ getCheckoutShippingQuote: vi.fn() }));

const rawQuote = { subtotal: 20, platform_fee: 3, processing: 1.62, shipping: 4, tax: 1.38, total: 30, currency: 'USD' };
const quote = readServerCheckoutQuote(rawQuote, 'USD', 'fixture-cart')!;
const estimate = { subtotal: 20, shipping: 4, tax: 1.68, total: 25.68, currency: 'USD' };
let mounted: ReactTestRenderer | null = null;

beforeEach(() => {
  vi.stubEnv('VITE_PAYMENT_PROVIDER', 'paypal');
  vi.stubEnv('VITE_PAYMENTS_ENABLED', 'false');
  vi.stubEnv('VITE_PAYPAL_CLIENT_ID', 'fixture-id-not-authority');
  // Keep shipping timers inert; this is a read-only payment gate test.
  vi.stubGlobal('window', { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() });
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => 'existing-order-reference') });
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  if (mounted) act(() => { mounted?.unmount(); });
  mounted = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('checkout payment review and explicit consent', () => {
  it('labels a pre-payment shipping estimate and does not invent separate fees', () => {
    const html = renderToStaticMarkup(<MarketplaceCheckoutReview estimate={estimate} fulfillment="shipping" quote={null} accepted={false} onAccept={() => {}} paymentsReady={false} />);
    expect(html).toContain('Estimated total');
    expect(html).toContain('$25.68');
    expect(html).toContain('may already include fees');
    expect(html).toContain('Nothing can be charged');
    expect(html).not.toContain('Beezio order fee');
    expect(html).not.toContain('type="checkbox"');
  });

  it('shows each exact itemized server amount, including zero fees, no claim of payment', () => {
    const html = renderToStaticMarkup(<MarketplaceCheckoutReview fulfillment="shipping" estimate={estimate} quote={quote} accepted={false} onAccept={() => {}} paymentsReady />);
    expect(html).toContain('Beezio order fee');
    expect(html).toContain('$3.00');
    expect(html).toContain('Payment processing allowance');
    expect(html).toContain('$1.62');
    expect(html).toContain('Total to approve');
    expect(html).toContain('$30.00');
    expect(html).toContain('No payment has been submitted');
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('checked=""');
    const waived = readServerCheckoutQuote({ ...rawQuote, platform_fee: 0, total: 27 }, 'USD', 'waiver')!;
    const waivedMarkup = renderToStaticMarkup(<MarketplaceCheckoutReview fulfillment="shipping" estimate={estimate} quote={waived} accepted={false} onAccept={() => {}} paymentsReady />);
    expect(waivedMarkup).toContain('$0.00');
  });

  it.each(['pickup', 'service', 'restaurant'] as const)('keeps non-shipping fulfillment %s explicit', fulfillment => {
    const revised = { ...estimate, shipping: 0, tax: 1.4, total: 21.4 };
    const html = renderToStaticMarkup(<MarketplaceCheckoutReview fulfillment={fulfillment} estimate={revised} quote={null} accepted={false} onAccept={() => {}} paymentsReady />);
    expect(html).toContain('Shipping (not required)');
    expect(html).toContain('$0.00');
  });

  it('does not pretend a legacy order quote itemizes its fees', () => {
    const bundled = readServerCheckoutQuote({ shipping: 5, tax: 2, total: 27, currency: 'USD' }, 'USD', 'legacy')!;
    const html = renderToStaticMarkup(<MarketplaceCheckoutReview fulfillment="shipping" estimate={estimate} quote={bundled} accepted={false} onAccept={() => {}} paymentsReady />);
    expect(html).toContain('Listed items (fees included in this amount)');
    expect(html).not.toContain('Beezio order fee');
    expect(html).toContain('$20.00');
  });

  it.each([
    { ...rawQuote, total: 30.01 },
    { ...rawQuote, processing: -1 },
    { ...rawQuote, processing: 1.623 },
    { ...rawQuote, platform_fee: undefined },
    { ...rawQuote, currency: 'CAD' },
    { ...rawQuote, total: '30.00' },
    { shipping: 5, tax: 2, total: 3, currency: 'USD' },
    { shipping: 0, tax: 0, total: Infinity, currency: 'USD' },
  ])('rejects invalid, partial or inconsistent server quote %j', invalid => {
    expect(readServerCheckoutQuote(invalid, 'USD', 'fixture-cart')).toBeNull();
  });

  it('consent applies only to the exact presented quote object and unchanged checkout payload', () => {
    expect(isCheckoutQuoteAccepted(quote, null, 'fixture-cart')).toBe(false);
    expect(isCheckoutQuoteAccepted(quote, quote, 'fixture-cart')).toBe(true);
    expect(isCheckoutQuoteAccepted(quote, quote, 'changed-address')).toBe(false);
    expect(isCheckoutQuoteAccepted({ ...quote }, quote, 'fixture-cart')).toBe(false);
  });

  it('requires the explicit build flag, PayPal provider and verified server status', () => {
    expect(checkoutPayPalConfigured(undefined, 'paypal')).toBe(false);
    expect(checkoutPayPalConfigured('false', 'paypal')).toBe(false);
    expect(checkoutPayPalConfigured('true', 'stripe')).toBe(false);
    expect(checkoutPayPalConfigured('true', 'paypal')).toBe(true);
    expect(checkoutPayPalRuntime({ enabled: false, ok: true, env: 'live', publicClientId: 'fake' })).toBeNull();
    expect(checkoutPayPalRuntime({ enabled: true, ok: false, env: 'live', publicClientId: 'fake' })).toBeNull();
    expect(checkoutPayPalRuntime({ enabled: true, ok: true, env: 'live', publicClientId: '' })).toBeNull();
    expect(checkoutPayPalRuntime({ enabled: true, ok: true, env: 'sandbox', publicClientId: 'fixture' })).toEqual({ clientId: 'fixture', env: 'sandbox' });
  });

  it('only accepts a matching, verified paid PayPal order response', () => {
    const order = { id: 'order', provider_order_id: 'provider', payment_provider: 'paypal', payment_status: 'paid' };
    expect(isVerifiedPayPalOrder({ order }, 'order', 'provider')).toBe(true);
    expect(isVerifiedPayPalOrder({ order }, 'another', 'provider')).toBe(false);
    expect(isVerifiedPayPalOrder({ order }, 'order', 'another')).toBe(false);
    expect(isVerifiedPayPalOrder({ order: { ...order, payment_status: 'pending' } }, 'order', 'provider')).toBe(false);
    expect(isVerifiedPayPalOrder({ order: { ...order, payment_provider: 'stripe' } }, 'order', 'provider')).toBe(false);
    expect(isVerifiedPayPalOrder({ ok: true, order_id: 'order' }, 'order', 'provider')).toBe(false);
  });

  it('mounts the actual checkout form with payments disabled and pending recovery, no SDK or payment request', async () => {
    await act(async () => { mounted = create(<CheckoutForm amount={25.68} onSuccess={vi.fn()} onError={vi.fn()} />); });
    const root = mounted!.root;
    const html = JSON.stringify(mounted!.toJSON());
    expect(html).toContain('2. Review your order');
    expect(html).toContain('Payments are temporarily unavailable');
    expect(html).not.toContain('Pay with card');
    expect(html).not.toContain('Continue existing checkout with PayPal');
    expect(root.findAllByType('button').some(b => b.props.disabled === true && b.props.children === 'Check existing payment')).toBe(true);
    expect(root.findByProps({ id: 'checkout-name' })).toBeDefined();
    expect(root.findByProps({ htmlFor: 'checkout-name' })).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('mounts actual form with stale public client ID and a server pause, requests only runtime status', async () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true');
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ enabled: false, ok: false, env: 'live', publicClientId: 'stale' }) } as Response);
    await act(async () => { mounted = create(<CheckoutForm amount={25.68} onSuccess={vi.fn()} onError={vi.fn()} />); });
    const html = JSON.stringify(mounted!.toJSON());
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/paypal/status', { method: 'GET' });
    expect(html).not.toContain('3. Pay with PayPal');
    expect(html).not.toContain('Pay with card');
    expect(html).toContain('No payment can be started');
    expect(fixture.getSession).not.toHaveBeenCalled();
    expect(fixture.clearCart).not.toHaveBeenCalled();
  });
  it('does not clear or add to a cart when the older direct-buy modal is opened while payments are paused', async () => {
    const product = { id: 'different-item', title: 'Different item', price: 12, images: [], seller_id: 'another-seller', commission_rate: 0, shipping_cost: 3 };
    await act(async () => { mounted = create(<MemoryRouter><PaymentForm product={product} onSuccess={vi.fn()} onError={vi.fn()} /></MemoryRouter>); });
    expect(JSON.stringify(mounted!.toJSON())).toContain('No items or payments were changed');
    expect(fixture.addToCart).not.toHaveBeenCalled();
    expect(fixture.clearCart).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves an existing cart even when the older direct-buy modal has a positive client flag', async () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true');
    const product = { id: 'different-item', title: 'Different item', price: 12, images: [], seller_id: 'another-seller', commission_rate: 0, shipping_cost: 3 };
    await act(async () => { mounted = create(<MemoryRouter><PaymentForm product={product} onSuccess={vi.fn()} onError={vi.fn()} /></MemoryRouter>); });
    expect(JSON.stringify(mounted!.toJSON())).toContain('No items were removed');
    expect(fixture.addToCart).not.toHaveBeenCalled();
    expect(fixture.clearCart).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not POST a capture from the return page when the client payments flag is off', async () => {
    await act(async () => { mounted = create(<MemoryRouter initialEntries={['/checkout/success?token=existing-order']}><CheckoutSuccessPage /></MemoryRouter>); });
    expect(JSON.stringify(mounted!.toJSON())).toContain('Payment not confirmed');
    expect(fetch).not.toHaveBeenCalled();
    expect(fixture.getSession).not.toHaveBeenCalled();
  });

  it('does not POST a capture from the return page when PayPal server status is paused', async () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true');
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ enabled: false, ok: false }) } as Response);
    await act(async () => { mounted = create(<MemoryRouter initialEntries={['/checkout/success?token=existing-order']}><CheckoutSuccessPage /></MemoryRouter>); });
    expect(JSON.stringify(mounted!.toJSON())).toContain('Payment not confirmed');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/paypal/status', { method: 'GET' });
    expect(fixture.getSession).not.toHaveBeenCalled();
  });

  it('return page uses the verified shopper bearer on a synthetic existing capture attempt', async () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true');
    fixture.getSession.mockResolvedValue({ data: { session: { access_token: 'fixture-not-a-credential' } } });
    vi.mocked(fetch)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ enabled: true, ok: true, env: 'sandbox', publicClientId: 'fixture-public' }) } as Response)
      .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: 'Fixture payment not approved' }) } as Response);
    await act(async () => { mounted = create(<MemoryRouter initialEntries={['/checkout/success?token=existing-order']}><CheckoutSuccessPage /></MemoryRouter>); });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledWith('/api/paypal/capture-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture-not-a-credential' },
      body: JSON.stringify({ orderID: 'existing-order' }),
    });
    expect(JSON.stringify(mounted!.toJSON())).toContain('Payment not confirmed');
  });

  it('return page without a current shopper session cannot POST capture', async () => {
    vi.stubEnv('VITE_PAYMENTS_ENABLED', 'true');
    fixture.getSession.mockResolvedValue({ data: { session: null } });
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ enabled: true, ok: true, env: 'sandbox', publicClientId: 'fixture-public' }) } as Response);
    await act(async () => { mounted = create(<MemoryRouter initialEntries={['/checkout/success?token=existing-order']}><CheckoutSuccessPage /></MemoryRouter>); });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/paypal/status', { method: 'GET' });
    expect(JSON.stringify(mounted!.toJSON())).toContain('Sign in to verify your existing payment');
  });

});
