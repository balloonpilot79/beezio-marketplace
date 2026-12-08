import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { PayPalProvider, PayPalProviderError } from './PayPalProvider';

vi.mock('../paypal', () => ({
  getPayPalAccessToken: vi.fn(async () => 'token-123'),
  getPayPalBaseUrl: vi.fn(async () => 'https://api-m.sandbox.paypal.com'),
  paypalRequestId: vi.fn(() => 'request-123'),
  verifyWebhookSignature: vi.fn(async () => true),
}));

describe('PayPalProvider.createOrder', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests no shipping address or shipping charge for local pickup', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true, json: async () => ({ id: 'pickup-order' }),
    } as Response);
    await new PayPalProvider().createOrder({
      currency: 'USD', subtotal: 5, shipping: 0, tax: 0.35, localPickup: true,
      items: [{ name: 'Vintage item', quantity: 1, unit_amount: 5, category: 'PHYSICAL_GOODS' }],
    });
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload.payment_source.paypal.experience_context.shipping_preference).toBe('NO_SHIPPING');
    expect(payload.purchase_units[0].amount.breakdown.shipping.value).toBe('0.00');
    expect(payload.purchase_units[0].amount.value).toBe('5.35');
  });

  it('preserves digital goods categories in the PayPal payload', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch' as any).mockResolvedValue({
      ok: true,
      json: async () => ({
        id: 'paypal-order-1',
        links: [],
      }),
    } as Response);

    const provider = new PayPalProvider();

    await provider.createOrder({
      currency: 'USD',
      subtotal: 10,
      shipping: 0,
      tax: 0,
      items: [
        {
          name: 'Digital item',
          quantity: 1,
          unit_amount: 10,
          category: 'DIGITAL_GOODS',
        },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const payload = JSON.parse(String(init?.body || '{}'));
    expect(payload.purchase_units?.[0]?.items?.[0]?.category).toBe('DIGITAL_GOODS');
  });

  it('leaves the payment source open for hosted card fields to attach a card', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'card-order' })),
    );
    const result = await new PayPalProvider().createOrder({
      paymentMethod: 'card',
      currency: 'USD',
      subtotal: 5,
      shipping: 2,
      tax: 0.35,
      items: [{ name: 'Vintage item', quantity: 1, unit_amount: 5 }],
    });

    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).not.toHaveProperty('payment_source');
    expect(payload.purchase_units[0].amount.value).toBe('7.35');
    expect(result.providerOrderId).toBe('card-order');
  });
});

describe('PayPalProvider.captureOrder', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('surfaces payer approval required as a non-500 provider error', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch' as any)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: 'APPROVED' }) } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 422,
        json: async () => ({
          details: [
            {
              issue: 'ORDER_NOT_APPROVED',
              description: "Payer has not yet approved the Order for payment.",
            },
          ],
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'paypal-order-1',
          status: 'PAYER_ACTION_REQUIRED',
          links: [
            {
              rel: 'payer-action',
              href: 'https://www.sandbox.paypal.com/checkoutnow?token=paypal-order-1',
            },
          ],
        }),
      } as Response);

    const provider = new PayPalProvider();

    await expect(provider.captureOrder('paypal-order-1')).rejects.toMatchObject<Partial<PayPalProviderError>>({
      name: 'PayPalProviderError',
      statusCode: 409,
      code: 'PAYER_ACTION_REQUIRED',
      approveUrl: 'https://www.sandbox.paypal.com/checkoutnow?token=paypal-order-1',
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

const completed = { id: 'ORDER', status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ id: 'CAPTURE', status: 'COMPLETED' }] } }] };
const reply = (body: any, status = 200) => new Response(JSON.stringify(body), { status });
describe('PayPal payment evidence', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
  afterEach(() => vi.unstubAllGlobals());
  it('does not submit a capture if the approved order total does not match the saved price', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(reply({
      status: 'APPROVED', purchase_units: [{ amount: { value: '34.75', currency_code: 'USD' } }],
    }));
    await expect(new PayPalProvider().captureOrder('ORDER', 'stable-key', { total: 34.74, currency: 'USD' }))
      .rejects.toMatchObject({ code: 'PAYPAL_AMOUNT_MISMATCH' });
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][1]?.method).toBe('GET');
  });
  it('requires a completed capture and uses the supplied retry identifier', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(reply({ status: 'APPROVED' })).mockResolvedValueOnce(reply(completed));
    expect((await new PayPalProvider().captureOrder('ORDER', 'stable-key')).providerCaptureId).toBe('CAPTURE');
    expect(vi.mocked(fetch).mock.calls[1][1]?.headers).toMatchObject({ 'PayPal-Request-Id': 'stable-key' });
  });
  it.each([
    { id: 'ORDER', status: 'APPROVED' },
    { ...completed, purchase_units: [{ payments: { captures: [{ id: 'CAPTURE', status: 'PENDING' }] } }] },
    { ...completed, purchase_units: [] },
  ])('does not mark incomplete payments paid: %j', async payload => {
    vi.mocked(fetch).mockResolvedValue(reply(payload));
    await expect(new PayPalProvider().captureOrder('ORDER', 'stable-key')).rejects.toMatchObject({ code: 'PAYMENT_NOT_COMPLETED' });
  });
  it('reconciles completed payments using only a read request', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(reply(completed));
    expect((await new PayPalProvider().captureOrder('ORDER', 'stable-key')).providerCaptureId).toBe('CAPTURE');
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetch).mock.calls[0][1]?.method).toBe('GET');
  });
  it('recovers an already captured payment using verified existing capture evidence', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(reply({status:'APPROVED'})).mockResolvedValueOnce(reply({ details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] }, 422)).mockResolvedValueOnce(reply(completed));
    expect((await new PayPalProvider().captureOrder('ORDER', 'stable-key')).providerCaptureId).toBe('CAPTURE');
    expect(vi.mocked(fetch).mock.calls[2][1]?.method).toBe('GET');
  });
});
