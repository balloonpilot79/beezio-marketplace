import { businessPath } from './businessNavigation';

export const freeListingTasks = [
  { label: 'Post a Deal', to: '/business/community?compose=deal#business-post', detail: 'Restaurants and local shops · one free update per day' },
  { label: 'Add a Home', to: '/business/listings?kind=property', detail: 'Real estate · standard listing' },
  { label: 'Add a Vehicle', to: '/business/listings?kind=vehicle', detail: 'Auto · standard classified listing' },
  { label: 'Add a Product', to: '/business/products/add', detail: 'Sell a product in the Marketplace' },
  { label: 'Edit My Business Page', to: '/business/community', detail: 'Update your business details' },
];

export function dashboardBusinessTasks(section: string, pathname: string, tab: string, canBrowseAffiliate: boolean) {
  const home = businessPath(section);
  const actions = [
    ['Orders', businessPath(section, 'orders'), ['orders', 'shipping', 'fulfillment'].includes(tab)],
    ['Products', businessPath(section, 'products'), tab === 'products'],
    ['Earnings', businessPath(section, 'financials'), ['financials', 'payouts', 'earnings'].includes(tab)],
  ] as const;
  const input = [
    ['Customize my store', '/store-builder', false],
    ['Post a Deal', '/business/community?compose=deal#business-post', pathname === '/business/community'],
    ['Add a Home', '/business/listings?kind=property', false],
    ['Add a Vehicle', '/business/listings?kind=vehicle', false],
    ['Add an event', '/business/events', pathname === '/business/events'],
    ['Add a menu', '/business/menu', pathname === '/business/menu'],
    ['Product sharing tools', '/business/promote', pathname === '/business/promote'],
    ['Single product promotion', businessPath(section, 'single-product'), tab === 'single-product'],
    ['Recruitment promotions', businessPath(section, 'influencer-promo'), tab === 'influencer-promo'],
    ['Analytics', businessPath(section, 'analytics'), tab === 'analytics'],
    ['Help', businessPath(section, 'support'), tab === 'support'],
    ['Refer & Earn', '/account?tab=ambassador', false],
    ['Optional advertising', '/business/promotions', pathname === '/business/promotions'],
    ['Shop Marketplace', '/marketplace', false],
  ] as const;
  return {
    primary: [{ label: 'Business home', to: home, active: !tab && (pathname === '/business' || pathname === '/business/seller') },
      ...actions.map(([label, to, active]) => ({ label, to, active }))],
    more: [...input.map(([label, to, active]) => ({ label, to, active })),
      ...(canBrowseAffiliate ? [{ label: 'Affiliate tools', to: '/affiliate/dashboard', active: false }] : [])],
  };
}

export const buyerPrimaryTasks = [
  ['overview', 'Account home'], ['orders', 'Orders & receipts'], ['wishlist', 'Saved items'], ['support', 'Get help'],
] as const;
export const buyerMoreTasks = [
  ['purchases', 'My purchases'], ['recommendations', 'For you'], ['affiliates', 'My affiliates'], ['ambassador', 'Refer & Earn'],
  ['watchlist', 'Price watchlist'], ['community', 'Community'],
] as const;
