import { describe, expect, it } from 'vitest';
import { currentReviewedTown } from '../components/daytonaMarket.js';

describe('McK’s Thursday burger offer', () => {
  const campaign = Date.parse('2026-12-17T23:00:00Z');
  const id = 'mcks-burger';

  it('is a reviewed Daytona deal with the verified merchant terms', () => {
    const deals = currentReviewedTown('Daytona Beach', 'FL', campaign)?.localDeals;
    expect(deals?.filter(deal => deal.id === id)).toHaveLength(1);
    expect(deals?.find(deal => deal.id === id)).toMatchObject({
      offer: '$6 half-pound burgers and $1 sides',
      sub: '218 S Beach St · Thursdays, 5–10 p.m. ET',
      url: 'https://www.mckstavernandbrewery.com/daily-specials/',
    });
    expect(currentReviewedTown('Orlando', 'FL', campaign)?.localDeals.some(deal => deal.id === id)).toBe(false);
  });

  it('automatically removes the offer at its next review cutoff', () => {
    const cutoff = Date.parse('2027-01-11T05:00:00Z');
    expect(currentReviewedTown('Daytona Beach', 'FL', cutoff - 1)?.localDeals.some(deal => deal.id === id)).toBe(true);
    expect(currentReviewedTown('Daytona Beach', 'FL', cutoff)?.localDeals.some(deal => deal.id === id)).toBe(false);
  });
});
