import { expect, it } from 'vitest';
import type { PublicActivity } from '../../shared/publicBusinessActivity';
import { chooseDailySpotlight } from './townDealSpotlight';

const start = Date.parse('2026-12-05T00:00:00Z');
const end = '2026-12-08T00:00:00Z';
const location = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const deal: PublicActivity = { id: 'a', owner_user_id: 'a', placement: 'daily_deal', title: 'Special',
  description: '', city: 'OTTUMWA', state: 'IA', zip: '52501', starts_at: '2026-12-04T00:00:00Z',
  ends_at: end, directory_spotlight_eligible: true };

it('selects only current paid-eligible daily deals in the requested municipality', () => {
  expect(chooseDailySpotlight([
    { ...deal, directory_spotlight_eligible: false },
    { ...deal, placement: 'featured' },
    { ...deal, city: 'Oskaloosa' },
    { ...deal, ends_at: '2026-12-04T12:00:00Z' },
    { ...deal, starts_at: '2026-12-06T12:00:00Z' },
  ], location, start)).toBeUndefined();
  expect(chooseDailySpotlight([deal], null, start)).toBeUndefined();
  expect(chooseDailySpotlight([deal], location, start)).toBe(deal);
});

it('rotates daily and does not depend on the caller’s ordering', () => {
  const other = { ...deal, id: 'b' };
  expect(chooseDailySpotlight([deal, other], location, start)).toBe(chooseDailySpotlight([other, deal], location, start));
  expect(chooseDailySpotlight([deal, other], location, start)).not.toBe(
    chooseDailySpotlight([deal, other], location, start + 86_400_000),
  );
});
