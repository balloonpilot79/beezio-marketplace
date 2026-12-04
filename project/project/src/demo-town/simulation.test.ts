import { describe, expect, it } from 'vitest';
import { catalogSections, initialCatalog, listing } from './catalog';
import { cartTotals, demoJob, initialState, placeDemoOrder, publishDemoListing, transitions } from './simulation';

describe('Maple Junction demo', () => {
  it('includes twenty cars and twenty residential properties, plus land and commercial listings', () => {
    expect(initialCatalog.filter(item => item.kind === 'vehicle')).toHaveLength(20);
    expect(initialCatalog.filter(item => item.id.startsWith('property-'))).toHaveLength(20);
    expect(initialCatalog.filter(item => item.kind === 'property')).toHaveLength(22);
    const homes = initialCatalog.filter(item => item.id.startsWith('property-'));
    const offices = initialCatalog.filter(item => item.kind === 'brokerage');
    for (const office of offices) {
      expect(homes.filter(home => home.business === office.business)).toHaveLength(5);
    }
    for (const home of homes) expect(home.photos).toHaveLength(12);
    expect(new Set(homes.flatMap(home => home.photos || [])).size).toBe(240);
  });

  it('gives each restaurant a distinct photo and populates every category', () => {
    const restaurants = initialCatalog.filter(item => item.kind === 'restaurant');
    expect(restaurants.every(item => item.image)).toBe(true);
    expect(new Set(restaurants.map(item => item.image)).size).toBe(restaurants.length);
    expect(new Set(initialCatalog.map(item => item.art))).toEqual(new Set(Object.keys(catalogSections)));
    expect(initialCatalog.find(item => item.id === 'service-2')?.business).toBe('Northside Snow & Mow');
  });

  it('prices a demo cart, caps stock and preserves catalog fixture data', () => {
    const state = { ...initialState, cart: { 'product-0': 20, 'deal-0': 1, 'vehicle-0': 1 }, referral: true };
    const totals = cartTotals(state);
    expect(totals).toMatchObject({ subtotal: 186, shipping: 4.95, tax: 13.02, total: 203.97 });
    const result = placeDemoOrder(state, 'MJ-TEST');
    expect(result.cart).toEqual({});
    expect(result.listings.find(item => item.id === 'product-0')?.stock).toBe(0);
    expect(initialCatalog.find(item => item.id === 'product-0')?.stock).toBe(12);
    expect(result.activity[0]).toMatchObject({ quantity: 12, referral: true, status: 'Paid' });
    expect(result.activity[1]).toMatchObject({ pickupCode: 'MJ-TEST-2', referral: false });
    expect(placeDemoOrder(result, 'MJ-RETRY')).toBe(result);
  });

  it('sends a sample alert only to an enabled follower', () => {
    const draft = listing('sample', 'deal', 'deals', 'Coffee and cake', 'Special', { business: 'Maple Street Café' });
    expect(publishDemoListing(initialState, draft).notices).toHaveLength(0);
    const follower = { ...initialState, follows: [draft.business] };
    expect(publishDemoListing({ ...follower, notifications: false }, draft).notices).toHaveLength(0);
    expect(publishDemoListing(follower, draft).notices[0]).toMatchObject({ listingId: draft.id, read: false });
  });

  it('holds disputed service jobs for the demo admin before payout', () => {
    const request = demoJob('MJ-JOB', 'Mowing', 65, '104 Maple Lane');
    expect(request.details).toContain('provider $60.00');
    expect(transitions(request)).toContainEqual({ label: 'Accept and simulate payment', to: 'Accepted', role: 'business' });
    expect(transitions({ ...request, status: 'In review' }).map(action => action.role)).toEqual(['admin', 'admin']);
    expect(transitions({ ...request, status: 'Payout eligible' })).toEqual([{ label: 'Simulate payout', to: 'Paid out', role: 'admin' }]);
  });
});
