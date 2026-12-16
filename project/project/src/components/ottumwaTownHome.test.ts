import { describe, expect, it } from 'vitest';
import { currentReviewedTown, mergePublishedTownEvents } from './daytonaMarket.js';

const now = Date.parse('2026-12-16T05:45:00Z');

describe('Ottumwa town homepage', () => {
  it('keeps the Christian’s storefront first in Ottumwa, not in other towns', () => {
    const store = currentReviewedTown('Ottumwa', 'IA', now)?.townBusinesses[0];
    expect(store?.url).toBe('https://beezio.co/store/christiansicecream');
    expect(currentReviewedTown('Ottumwa', 'IA', Date.parse('2027-01-12T12:00Z'))?.townBusinesses[0]).toEqual(store);
    expect(currentReviewedTown('Orlando', 'FL', now)?.townBusinesses.some(item => item.id === store?.id)).toBe(false);
  });

  it('merges upcoming published events, omitting past starts and duplicate editorial events', () => {
    const bash = { id: 'native-bash', title: 'Jingle Bell Bash', starts: '2026-12-18T23:30Z', until: '2026-12-19T01:30Z' };
    const prior = { ...bash, id: 'expired', starts: '2026-12-15T23:30Z' };
    const editorial = [
      { ...bash, id: 'editorial', title: 'Jingle Bell Bash!' },
      { ...bash, id: 'vendor-market', title: 'Hometown Christmas Craft & Vendor Event', until: '2026-12-19T21:00Z', starts: undefined },
    ];
    expect(mergePublishedTownEvents(editorial, [bash, prior], now).map(row => row.id))
      .toEqual(['native-bash', 'vendor-market']);
    expect(mergePublishedTownEvents([], [bash], Date.parse('2026-12-19T00:00Z'))).toEqual([]);
  });
});
