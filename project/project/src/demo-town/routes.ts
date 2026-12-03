import type { Section } from './catalog';

export const views = ['shopper', 'business', 'affiliate', 'admin'] as const;
export type View = typeof views[number];
export const dashboardLabels = { shopper: 'Shopper', business: 'Business', affiliate: 'Affiliate & referrals', admin: 'Town admin' };
export const home = '/demo-town/';
export const detail = (id: string) => home + '?' + new URLSearchParams({ listing: id });
export const browse = (section: Section) => home + '?browse=' + section;
export const dashboard = (view: View, business?: string) =>
  home + '?' + new URLSearchParams({ dashboard: view, ...(business ? { business } : {}) });
