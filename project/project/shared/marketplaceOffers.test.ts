import { describe, expect, it } from 'vitest';
import { getOfferCommission, matchesOfferArea, offerFulfillment } from './marketplaceOffers';
import { readBusinessDirectoryListing } from './businessDirectoryListing';
import { US_STATE_CODES } from './usStates';
import { getServiceAreaState, matchesServiceAddress, parseServiceAddress, parseServiceDetails } from './serviceBookings';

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

it('keeps services local to the configured state and ZIP while allowing nationwide affiliate discovery', () => {
  const service = offerFulfillment({ service_details: { state: 'FL', zipCodes: ['32114'] } }, null,
    { city: 'Daytona Beach', state: 'FL', zip: '32114' });
  expect(matchesOfferArea(service, { state: 'FL', zip: '32114' }, 'local')).toBe(true);
  expect(matchesOfferArea(service, { state: 'FL', zip: '32115' }, 'local')).toBe(false);
  expect(matchesOfferArea(service, { state: 'IA', zip: '32114' }, 'local')).toBe(false);
  expect(matchesOfferArea(service, { state: 'FL' }, 'state')).toBe(true);
  expect(matchesOfferArea(service, { state: 'IA' }, 'nationwide')).toBe(true);
});

it('validates each US state and preserves coverage and storage shape for legacy Iowa bookings', () => {
  const details = { kind: 'lawn_care', amountCents: 5000, commissionCents: 500, funding: 'buyer_price', zipCodes: ['52501'], terms: 'Call before arriving.' };
  expect(US_STATE_CODES.size).toBe(51);
  for (const state of US_STATE_CODES) {
    const offer = parseServiceDetails({ ...details, state });
    expect(offer?.state).toBe(state);
    expect(matchesServiceAddress(offer!, { state, zip: '52501' })).toBe(true);
  }
  expect(parseServiceDetails({ ...details, state: 'XX' })).toBeNull();
  expect(parseServiceAddress({ line1: '1 Test St', city: 'Test', state: 'XX', zip: '52501' })).toBeNull();
  expect(parseServiceDetails(details)).toEqual(details);
  expect(getServiceAreaState(parseServiceDetails(details)!)).toBe('IA');
});
