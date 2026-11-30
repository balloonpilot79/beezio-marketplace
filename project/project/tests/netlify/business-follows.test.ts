import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';
import { handler } from '../../netlify/functions/business-follows';

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  write: vi.fn(),
  filter: vi.fn(),
  from: vi.fn(),
}));
vi.mock('../../netlify/functions/_lib/auth', () => ({ requireAuthenticatedProfile: mocks.authenticate }));
vi.mock('../../netlify/functions/_lib/supabase', () => ({ createSupabaseAdmin: () => ({ from: mocks.from }) }));

const event = (following: boolean): HandlerEvent => ({
  httpMethod: 'POST',
  headers: {},
  queryStringParameters: { store: 'ice-cream-shop' },
  body: JSON.stringify({ following, shopper_id: 'another-shopper' }),
} as HandlerEvent);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authenticate.mockResolvedValue({ userId: 'actual-shopper' });
  const stores = {
    store_settings: { seller_id: 'eligible-store', layout_config: {
      business_directory: { enabled: true, category: 'Ice cream', city: 'Ottumwa', state: 'IA' },
    } },
    profiles: { id: 'eligible-store', role: 'seller' },
  } as Record<string, unknown>;
  mocks.from.mockImplementation(table => {
    const query = {
      select: () => query,
      eq: (...filters: unknown[]) => {
        if (table === 'business_follows') mocks.filter(...filters);
        return query;
      },
      maybeSingle: async () => ({ data: stores[table] }),
      upsert: mocks.write,
      delete: () => query,
    };
    return query;
  });
  mocks.write.mockResolvedValue({ error: null });
});

describe('business follows', () => {
  it('ignores a client-supplied shopper ID and saves each follow only once', async () => {
    const result = await handler(event(true), {} as never, vi.fn());
    expect(result?.statusCode).toBe(200);
    expect(mocks.write).toHaveBeenCalledWith({ shopper_id: 'actual-shopper', seller_id: 'eligible-store' }, { ignoreDuplicates: true });
  });

  it('scopes deletion to the authenticated shopper and the selected business', async () => {
    const result = await handler(event(false), {} as never, vi.fn());
    expect(result?.statusCode).toBe(200);
    expect(mocks.filter).toHaveBeenCalledWith('shopper_id', 'actual-shopper');
    expect(mocks.filter).toHaveBeenCalledWith('seller_id', 'eligible-store');
  });

  it('rejects anonymous requests before reading the database', async () => {
    mocks.authenticate.mockRejectedValueOnce(Object.assign(new Error('Unauthorized'), { statusCode: 401 }));
    const result = await handler(event(true), {} as never, vi.fn());
    expect(result?.statusCode).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
