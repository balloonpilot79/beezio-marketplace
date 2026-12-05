import { describe, expect, it } from 'vitest';
import { inDealTown, readLocalDealTag, tagLocalDeal } from '../../shared/localDealTags';
import type { Activity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import type { MarketplaceOffer } from './marketplaceOffers';
import { categorizedTownDeals, forLocalDealTag } from './taggedLocalDeals';

const town = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const now = Date.parse('2026-12-05T18:00:00Z');
const base: Activity = {
  ...town, owner_user_id: 'christians', id: 'cake', title: 'Christmas Tree Cake Blitz — Deal of the Week',
  description: 'This week only', starts_at: '2026-12-01T00:00:00Z', ends_at: '2026-12-07T00:00:00Z',
};
const product: MarketplaceOffer = {
  id: 'mug', title: 'Christmas coffee mug', category: 'Merchandise', seller: 'Local business', price: 10, images: [],
  fulfillment: { kind: 'shipping', region: town },
};
const stores: PublicStore[] = [{ slug: 'christians', name: "Christian's Ice Cream", image: null, businessOwnerId: 'christians',
  directory: { ...town, enabled: true, category: 'Ice cream', phone: '' } }];

describe('automated deal tags', () => {
  it.each([
    ['Free tire rotation with purchase', 'Car dealership', 'automotive'],
    ['Take $20 off tree trimming', 'Home services', 'services'],
    ['Christmas Tree Cake Blitz', '', 'restaurants'],
    ['Cafe holiday coffee mug', 'Cafe', 'retail'],
    ['Zip-line tickets for two', '', 'things-to-do'],
    ['Used truck special', '', 'vehicles'],
    ['Open house on Saturday', '', 'real-estate'],
    ['Weekend special', 'Ice cream', 'restaurants'],
    ['Weekend special', 'Hotel', undefined],
  ])('uses conservative rules for %s (%s)', (title, businessType, tag) => {
    expect(tagLocalDeal({ title, businessType })).toBe(tag);
  });

  it('honors restaurant and service fulfillment and rejects unknown query filters', () => {
    expect(tagLocalDeal({ title: 'Dinner and a show', fulfillmentKind: 'restaurant' })).toBe('restaurants');
    expect(tagLocalDeal({ title: 'Weekend haircut', productCategory: 'Retail', fulfillmentKind: 'service' })).toBe('services');
    expect(readLocalDealTag('constructor')).toBeUndefined();
  });

  it('never uses title text or a shared ZIP as a substitute for the recorded town', () => {
    expect(inDealTown(town, town)).toBe(true);
    expect(inDealTown({ ...town, city: 'Springfield' }, town)).toBe(false);
    expect(inDealTown({ ...town, state: 'FL' }, town)).toBe(false);
    expect(inDealTown({ ...town, city: '' }, town)).toBe(true);
    expect(inDealTown({ ...town, city: '', zip: '' }, town)).toBe(false);
  });

  it('routes only current local rows, deduplicates linked products, and retains unclassified deals', () => {
    const data = categorizedTownDeals(town, [
      base, { ...base, id: 'mug-deal', title: 'Coffee mug', product_id: 'mug' },
      { ...base, id: 'unknown', owner_user_id: 'other', title: 'Weekend special' },
      { ...base, id: 'future', starts_at: '2026-12-06T00:00:00Z' },
      { ...base, id: 'expired', ends_at: '2026-12-04T00:00:00Z' },
      { ...base, id: 'wrong-town', city: 'Daytona Beach', state: 'FL' },
      { ...base, id: 'an-event', event_type: 'community' },
    ], [product, { ...product, id: 'other-city', fulfillment: { kind: 'shipping', region: { ...town, city: 'Pella' } } }], stores, now);
    expect(forLocalDealTag(data, 'restaurants').posts.map(row => row.id)).toEqual(['cake']);
    expect(forLocalDealTag(data, 'retail').posts.map(row => row.id)).toEqual(['mug-deal']);
    expect(data.products).toEqual([]);
    expect(data.posts.find(({ row }) => row.id === 'unknown')?.tag).toBeUndefined();
    expect(data.posts.map(({ row }) => row.id)).toEqual(['cake', 'mug-deal', 'unknown']);
  });
});
