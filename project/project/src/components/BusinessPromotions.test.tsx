import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { LocalPromotions, useFeaturedBusinesses } from './BusinessPromotions';
import type { PublicStore } from '../hooks/usePublicStores';

const { activity } = vi.hoisted(() => ({
  activity: [
    { owner_user_id: 'near', city: 'South Daytona', state: 'FL', zip: '32114' },
    { owner_user_id: 'local', city: '  Daytona  Beach ', state: 'FL', zip: '32118' },
    { owner_user_id: 'outside', city: 'Daytona Beach', state: 'IA', zip: '32114' },
  ],
}));
vi.mock('../hooks/useBusinessActivity', () => ({ useBusinessActivity: () => ({ rows: activity }) }));
const stores = activity.map(({ owner_user_id }) => ({
  businessOwnerId: owner_user_id, slug: owner_user_id, name: owner_user_id, storePath: '/store/' + owner_user_id,
})) as PublicStore[];
const daytona = { city: 'Daytona Beach', state: 'FL', zip: '32114' };

describe('Featured Business town placement', () => {
  it('uses the exact city and state and does not borrow from another city with the same ZIP', () => {
    expect(useFeaturedBusinesses(daytona, stores, null, true).map(({ store }) => store.businessOwnerId)).toEqual(['local']);
    expect(useFeaturedBusinesses(daytona, stores, null).map(({ store }) => store.businessOwnerId)).toContain('near');
  });
  it('does not render an empty featured section for an unfeatured town', () => {
    const featured = useFeaturedBusinesses({ city: 'Orlando', state: 'FL', zip: '' }, stores, null, true);
    expect(renderToStaticMarkup(<MemoryRouter><LocalPromotions featured={featured} /></MemoryRouter>)).toBe('');
  });
});
