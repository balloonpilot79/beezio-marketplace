import { describe, expect, it } from 'vitest';
import { getOfferCommission, matchesOfferArea, offerFulfillment } from './marketplaceOffers';
import { readBusinessDirectoryListing } from './businessDirectoryListing';

describe('marketplace offers', () => {
  it('requires seller opt-in and honors a stored zero payout over legacy fields', () => {
    expect(getOfferCommission({ affiliate_enabled: false, affiliate_payout_amount: 3 })).toBeNull();
    expect(getOfferCommission({ affiliate_enabled: true })).toBeNull();
    expect(getOfferCommission({ affiliate_enabled: true, affiliate_payout_amount: 0, commission_rate: 10 })).toBeNull();
    expect(getOfferCommission({ affiliate_enabled: true, affiliate_payout_amount: 3 })).toEqual({ type: 'flat', value: 3 });
    expect(getOfferCommission({ affiliate_enabled: true, commission_rate: 0.1 })).toEqual({ type: 'percent', value: 10 });
  });

  it('allows nationwide discovery while keeping restaurant fulfillment tied to its pickup ZIP', () => {
    const restaurant = offerFulfillment({
      restaurant_special: true, pickup_mode: 'pickup', pickup_state: 'IA', pickup_zip: '52501',
      restaurant_window: { startsAt: '2026-12-04T18:00:00Z', endsAt: '2026-12-04T20:00:00Z' },
    }, null);
    expect(restaurant.kind).toBe('restaurant');
    expect(matchesOfferArea(restaurant, { state: 'NE', zip: '68769' }, 'nationwide')).toBe(true);
    expect(matchesOfferArea(restaurant, { state: 'NE', zip: '68769' }, 'local')).toBe(false);
    expect(matchesOfferArea(restaurant, { state: 'IA', zip: '52501' }, 'local')).toBe(true);
    expect(matchesOfferArea(restaurant, { state: 'IA' }, 'state')).toBe(true);
  });

  it('checks the exact service ZIP and publishes only explicitly configured contact details', () => {
    const directory = readBusinessDirectoryListing({
      enabled: true, category: 'Lawn care', state: 'ia', city: 'Ottumwa', phone: '641-555-0100',
      hours: ' Saturday 9 AM–4 PM ', publicAddress: ' 101 Example Street ', privateNotes: 'private',
    });
    expect(directory).toMatchObject({ hours: 'Saturday 9 AM–4 PM', publicAddress: '101 Example Street', phone: '6415550100' });
    expect(directory).not.toHaveProperty('privateNotes');
    const service = offerFulfillment({ service_details: { zipCodes: ['52501', 'bad'] } }, directory);
    expect(matchesOfferArea(service, { state: 'IA', city: 'Ottumwa', zip: '52530' }, 'local')).toBe(false);
    expect(matchesOfferArea(service, { state: 'IA', zip: '52501' }, 'local')).toBe(true);
  });
});
