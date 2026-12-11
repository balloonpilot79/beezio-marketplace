import { describe, expect, it } from 'vitest';
import { currentReviewedTown } from '../components/daytonaMarket.js';

const now = Date.parse('2026-12-11T16:30:00Z');
describe('reviewed Iowa town deals', () => {
  it.each([
    ['Ottumwa', 'godfreys-game-day'], ['Des Moines', 'court-avenue-pizza'],
    ['Pella', 'pella-flatbreads'], ['Oskaloosa', 'oskaloosa-monday-pizza'],
    ['Knoxville', 'knoxville-specialty-pizza'],
  ])('serves %s deals independently', (town, expected) => {
    const listing = currentReviewedTown(town, 'IA', now);
    expect(listing?.localDeals.map(deal => deal.id)).toContain(expected);
    expect(listing?.localDeals.filter(deal => deal.id === expected)[0].url).toMatch(/^https:/);
    expect(currentReviewedTown(town, 'FL', now)).toBeNull();
  });
  it('does not keep unrechecked recurring offers indefinitely', () => {
    expect(currentReviewedTown('Pella', 'IA', Date.parse('2026-12-29T16:00:00Z'))?.localDeals).toEqual([]);
  });
});
