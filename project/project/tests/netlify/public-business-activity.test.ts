import type { HandlerEvent } from '@netlify/functions';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

const get = (kind: string, value = id) => handler({
  httpMethod: 'GET', queryStringParameters: { kind, id: value },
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
    expect(db.from).toHaveBeenCalledWith('business_promotions');
    expect(db.in).toHaveBeenCalledWith('placement', ['daily_deal', 'featured']);
    expect(db.eq).toHaveBeenCalledWith('cancelled', false);
    expect(db.lte).toHaveBeenCalledWith('starts_at', expect.any(String));
    expect(db.gt).toHaveBeenCalledWith('ends_at', expect.any(String));
  });

  it('rejects invalid links and reports database failures separately', async () => {
    expect((await get('events', 'not-a-uuid'))?.statusCode).toBe(404);
    expect((await get('drafts'))?.statusCode).toBe(404);
    expect(db.from).not.toHaveBeenCalled();
    db.maybeSingle.mockResolvedValue({ error: { message: 'Service unavailable' } });
    expect((await get('events'))?.statusCode).toBe(503);
  });
});
