import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';
import { handler } from '../../netlify/functions/business-follows';

const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), rpc: vi.fn(), resolve: vi.fn() }));
vi.mock('../../netlify/functions/_lib/auth', () => ({ getAuthedUser: mocks.authenticate }));
vi.mock('../../netlify/functions/_lib/supabase', () => ({ createSupabaseAdmin: () => ({ rpc: mocks.rpc }) }));
vi.mock('../../netlify/functions/public-store-resolve', () => ({ handler: mocks.resolve }));

const business = 'f11212ab-e9be-489d-8323-011ab0cdffda';
const event = (following: boolean, options: Partial<HandlerEvent> = {}): HandlerEvent => ({
  httpMethod: 'POST', headers: { authorization: 'Bearer test' }, queryStringParameters: { store: 'ice-cream-shop' },
  body: JSON.stringify({ following, shopper_id: 'another-shopper' }), ...options,
} as HandlerEvent);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authenticate.mockResolvedValue({ user: { id: 'actual-shopper' } });
  mocks.resolve.mockResolvedValue({ statusCode: 200, body: JSON.stringify({ store_id: business }) });
  mocks.rpc.mockResolvedValue({ error: null, data: null });
});

describe('business and community follows', () => {
  it.each([true, false])('only updates the authenticated shopper when following is %s', async following => {
    const result = await handler(event(following), {} as never, vi.fn());
    expect(result?.statusCode).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith('following_set_business', {
      shopper: 'actual-shopper', seller: business, slug: 'ice-cream-shop', follow: following,
    });
  });

  it('uses city and state without touching the shopper’s home location', async () => {
    const result = await handler(event(true, { queryStringParameters: { action: 'target', city: ' Orlando ', state: 'fl' } }), {} as never, vi.fn());
    expect(result?.statusCode).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('following_set_community', {
      shopper: 'actual-shopper', community_city: 'Orlando', community_state: 'FL', follow: true,
    });
  });

  it('rejects anonymous requests before resolving a storefront', async () => {
    const result = await handler(event(true, { headers: {} }), {} as never, vi.fn());
    expect(result?.statusCode).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it('rejects a push endpoint outside the supported browser services', async () => {
    const result = await handler(event(true, { queryStringParameters: { action: 'push' }, body: JSON.stringify({ endpoint: 'https://localhost/push' }) }), {} as never, vi.fn());
    expect(result?.statusCode).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
