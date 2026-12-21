import {describe, expect, it} from 'vitest';
import {chamberWelcomeWindow, normalizeChamberCode, type ChamberWelcomeRequest} from './chamberWelcomePolicy';

const baseline: ChamberWelcomeRequest = {
  partner: {id: 'chamber-1', status: 'active'},
  enrollment: {partnerId: 'chamber-1', ownerUserId: 'seller-1', status: 'verified',
    homeTown: {city: 'Oxford', state: 'NC'}, redeemed: {}},
  ownerUserId: 'seller-1', placement: 'daily_deal', targetTown: {city: 'oxford', state: 'nc'},
  startsAt: '2027-01-01T00:00:00.000Z', now: Date.parse('2026-12-21T00:00:00Z'),
};
describe('chamber welcome benefits', () => {
  it('keeps chamber codes distinct from shopper referral codes', () => {
    expect(normalizeChamberCode(' ch-abcdefgh ')).toBe('CH-ABCDEFGH');
    expect(normalizeChamberCode('BUYER1234')).toBeNull();
  });
  it('gives a three-day deal and seven-day feature without charging', () => {
    expect(chamberWelcomeWindow(baseline)).toMatchObject({durationDays: 3, chargeCents: 0, endsAt: '2027-01-04T00:00:00.000Z'});
    expect(chamberWelcomeWindow({...baseline, placement: 'featured'})).toMatchObject({durationDays: 7, chargeCents: 0, endsAt: '2027-01-08T00:00:00.000Z'});
  });
  it('requires matching verified membership and an active partner', () => {
    expect(() => chamberWelcomeWindow({...baseline, ownerUserId: 'other'})).toThrow();
    expect(() => chamberWelcomeWindow({...baseline, partner: {...baseline.partner, status: 'paused'}})).toThrow();
    expect(() => chamberWelcomeWindow({...baseline, enrollment: {...baseline.enrollment, partnerId: 'other'}})).toThrow();
    expect(() => chamberWelcomeWindow({...baseline, enrollment: {...baseline.enrollment, status: 'pending'}})).toThrow();
    expect(() => chamberWelcomeWindow({...baseline, enrollment: {...baseline.enrollment, status: 'revoked'}})).toThrow();
  });
  it('does not grant other-town placement or duplicate redemption', () => {
    expect(() => chamberWelcomeWindow({...baseline, targetTown: {city: 'Daytona Beach', state: 'FL'}})).toThrow();
    expect(() => chamberWelcomeWindow({...baseline, enrollment: {...baseline.enrollment, redeemed: {daily_deal: true}}})).toThrow();
    expect(chamberWelcomeWindow({...baseline, placement: 'featured', enrollment: {...baseline.enrollment, redeemed: {daily_deal: true}}})).toMatchObject({durationDays: 7});
  });
  it('rejects invalid or past scheduling', () => {
    expect(() => chamberWelcomeWindow({...baseline, startsAt: 'invalid'})).toThrow();
    expect(() => chamberWelcomeWindow({...baseline, startsAt: '2026-12-20T00:00:00.000Z'})).toThrow();
  });
});