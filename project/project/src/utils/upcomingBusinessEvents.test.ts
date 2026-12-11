import { describe, expect, it } from 'vitest';
import { currentReviewedTown } from '../components/daytonaMarket.js';
import { isUpcomingBusinessEvent } from './upcomingBusinessEvents';

describe('town content dates and location', () => {
  const now = Date.parse('2026-12-11T13:52:00Z');
  it('removes past starts with misleading end dates and invalid ranges', () => {
    expect(isUpcomingBusinessEvent({ starts_at: '2026-12-04T20:00:00Z', ends_at: '2027-01-01T00:00:00Z' }, now)).toBe(false);
    expect(isUpcomingBusinessEvent({ starts_at: '2026-12-12T21:00:00Z', ends_at: '2026-12-12T20:00:00Z' }, now)).toBe(false);
    expect(isUpcomingBusinessEvent({ starts_at: '2026-12-12T18:00:00Z', ends_at: '2026-12-12T20:00:00Z' }, now)).toBe(true);
  });
  it('keeps the reviewed feeds exact-town and drops expired events and deals', () => {
    const current = currentReviewedTown('Des Moines', 'IA', now);
    expect(current?.localDeals[0]?.id).toBe('court-avenue-pizza');
    expect(current?.upcoming.some(e => e.id === 'christkindlmarket')).toBe(true);
    expect(currentReviewedTown('Des Moines', 'NM', now)).toBeNull();
    const later = currentReviewedTown('Des Moines', 'IA', Date.parse('2026-12-21T12:00:00Z'));
    expect(later?.localDeals).toHaveLength(0);
    expect(later?.upcoming).toHaveLength(0);
  });
});
