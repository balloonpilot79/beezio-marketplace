import { describe, expect, it } from 'vitest';
import { freeListingTasks, dashboardBusinessTasks, buyerMoreTasks, buyerPrimaryTasks } from './dashboardTasks';

describe('simple dashboard task links', () => {
  it('starts with the free business update and existing property workspace, not checkout', () => {
    expect(freeListingTasks.slice(0, 3)).toMatchObject([
      { label: 'Post a Deal', to: '/business/community?compose=deal#business-post' },
      { label: 'Add a Home', to: '/business/listings?kind=property' },
      { label: 'Add a Vehicle', to: '/business/listings?kind=vehicle' },
    ]);
    expect(freeListingTasks.every(item => !/checkout|promotions|billing/.test(item.to))).toBe(true);
  });
  it('keeps earnings and help reachable, groups advertising under More and retains affiliate role gating', () => {
    const seller = dashboardBusinessTasks('seller', '/business', 'orders', false);
    expect(seller.primary.find(item => item.active)?.label).toBe('Orders');
    expect(seller.more.find(item => item.label === 'Optional advertising')?.to).toBe('/business/promotions');
    expect(seller.more.some(item => item.to === '/affiliate/dashboard')).toBe(false);
    expect(dashboardBusinessTasks('seller', '/business', '', true).more.some(item => item.to === '/affiliate/dashboard')).toBe(true);
  });
  it('prioritizes buyer order help and keeps member referrals a separate task', () => {
    expect(buyerPrimaryTasks.map(([id]) => id)).toEqual(['overview', 'orders', 'wishlist', 'support']);
    expect(buyerMoreTasks).toContainEqual(['ambassador', 'Refer & Earn']);
  });
});
