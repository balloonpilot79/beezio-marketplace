import type { HandlerEvent } from '@netlify/functions';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../../netlify/functions/public-business-activity';

const db = vi.hoisted(() => ({
  from: vi.fn(), select: vi.fn(), eq: vi.fn(), in: vi.fn(),
  lte: vi.fn(), gt: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => db }));
vi.mock('../../netlify/functions/_lib/env', () => ({ requireEnv: () => 'test' }));

const id = '10000000-0000-4000-8000-000000000001';

beforeEach(() => {
  vi.resetAllMocks();
  for (const method of [db.from, db.select, db.eq, db.in, db.lte, db.gt]) method.mockReturnValue(db);
});

afterEach(() => vi.unstubAllEnvs());

const get = (kind: string, value = id, rawUrl?: string) => handler({
  httpMethod: 'GET', rawUrl, queryStringParameters: { kind, id: value },
} as HandlerEvent, {} as never, vi.fn());

describe('public share links', () => {
  it('returns a single published, ongoing or upcoming event without a shopper session', async () => {
    const activity = { id, title: 'Community fair', event_type: 'community' };
    db.maybeSingle.mockResolvedValue({ data: activity });
    const result = await get('events');
    expect(result?.statusCode).toBe(200);
    expect(JSON.parse(result?.body ?? '{}')).toEqual({ activity });
    expect(db.from).toHaveBeenCalledWith('business_events');
    expect(db.eq).toHaveBeenCalledWith('status', 'published');
    expect(db.eq).toHaveBeenCalledWith('id', id);
    expect(db.gt).toHaveBeenCalledWith('ends_at', expect.any(String));
  });

  it('limits deals to active windows and excludes canceled or ended promotions', async () => {
    db.maybeSingle.mockResolvedValue({ data: null });
    expect((await get('deals'))?.statusCode).toBe(404);
    expect(db.from).toHaveBeenCalledWith('public_directory_promotions');
    expect(db.in).toHaveBeenCalledWith('placement', ['daily_deal', 'featured']);
    expect(db.eq).toHaveBeenCalledWith('cancelled', false);
    expect(db.lte).toHaveBeenCalledWith('starts_at', expect.any(String));
    expect(db.gt).toHaveBeenCalledWith('ends_at', expect.any(String));
  });

  it('preserves old public links only on a trusted preview with an absent new view', async () => {
    const origin = 'https://deploy-preview-136--beezio-marketplace.netlify.app';
    const oldDeal = { id, title: 'Legacy deal' };
    let missing = { code: 'PGRST205' };
    vi.stubEnv('CONTEXT', 'deploy-preview');
    db.maybeSingle.mockImplementation(async () => db.from.mock.lastCall?.[0] === 'public_directory_promotions'
      ? { error: missing } : { data: oldDeal });
    const preview = await get('deals', id, origin);
    expect(preview?.statusCode).toBe(200);
    expect(JSON.parse(preview?.body || '{}')).toEqual({ activity: oldDeal });
    expect(db.from).toHaveBeenLastCalledWith('business_promotions');
    db.from.mockClear();
    expect((await get('deals', id, 'https://beezio.co'))?.statusCode).toBe(503);
    expect(db.from).toHaveBeenCalledExactlyOnceWith('public_directory_promotions');
    db.from.mockClear();
    missing = { code: '42501' };
    expect((await get('deals', id, origin))?.statusCode).toBe(503);
    expect(db.from).toHaveBeenCalledExactlyOnceWith('public_directory_promotions');
    db.from.mockClear();
    missing = { code: 'PGRST205' };
    vi.stubEnv('CONTEXT', 'production');
    expect((await get('deals', id, origin))?.statusCode).toBe(503);
    expect(db.from).toHaveBeenCalledExactlyOnceWith('public_directory_promotions');
  });

  it('rejects invalid links and reports database failures separately', async () => {
    expect((await get('events', 'not-a-uuid'))?.statusCode).toBe(404);
    expect((await get('drafts'))?.statusCode).toBe(404);
    expect(db.from).not.toHaveBeenCalled();
    db.maybeSingle.mockResolvedValue({ error: { message: 'Service unavailable' } });
    expect((await get('events'))?.statusCode).toBe(503);
  });
});
