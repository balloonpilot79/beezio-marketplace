import type { Section } from './catalog';

export const views = ['shopper', 'business', 'affiliate'] as const;
export type View = typeof views[number];
export const dashboardLabels = { shopper: 'Shopper', business: 'Business', affiliate: 'Affiliate & referrals' };
export const home = '/demo-town/';
export const detail = (id: string) => home + '?' + new URLSearchParams({ listing: id });
export const browse = (section: Section) => home + '?browse=' + section;
export const dashboard = (view: View, business?: string) =>
  home + '?' + new URLSearchParams({ dashboard: view, ...(business ? { business } : {}) });

export function demoHref(path: string) {
  const url = new URL(path, 'https://beezio.co');
  const pages: Record<string, string> = {
    '/': home,
    '/marketplace': browse('products'),
    '/stores': browse('stores') + '&type=directory',
    '/deals': browse('deals'),
    '/real-estate': browse('homes'),
    '/vehicles': browse('vehicles'),
    '/events': browse('events'),
    '/things-to-do': browse('recreation'),
    '/services': browse('services'),
    '/restaurant-specials': browse('deals') + '&type=special',
    '/cart': home + '?cart=1',
    '/signup': dashboard('business') + '&start=1',
    '/sellers': dashboard('business') + '&start=1',
    '/business': dashboard('business'),
    '/business/products/add': dashboard('business') + '&tab=listings&add=1',
    '/store-builder': dashboard('business') + '&tab=page',
    '/business/promote': dashboard('affiliate'),
    '/business/invites': dashboard('affiliate'),
    '/affiliates': dashboard('affiliate'),
    '/referrals': dashboard('affiliate'),
    '/auth/login': home + '?login=1',
    '/join': dashboard('shopper'),
    '/account': dashboard('shopper'),
    '/profile': dashboard('shopper') + '&tab=alerts',
  };
  if (url.pathname === '/stores' && url.searchParams.get('group') === 'services') return browse('services');
  if (url.pathname === '/stores' && url.searchParams.get('group') === 'automotive') return browse('automotive');
  if (url.pathname === '/marketplace' && url.searchParams.get('category') === 'digital-products') {
    return browse('products') + '&type=digital';
  }
  if (url.pathname === '/marketplace' && url.searchParams.has('q')) {
    return browse('products') + '&' + new URLSearchParams({ q: url.searchParams.get('q') || '' });
  }
  if (url.pathname === '/marketplace' && url.searchParams.get('sort') === 'newest') {
    return browse('products') + '&sort=newest';
  }
  if (url.pathname === '/marketplace' && url.hash === '#categories') {
    return browse('products') + '#demo-categories';
  }
  if (url.pathname === '/business' && url.searchParams.get('tab') === 'financials') return dashboard('business') + '&tab=earnings';
  if (url.pathname === '/business' && url.searchParams.get('tab') === 'products') return dashboard('business') + '&tab=listings';
  return pages[url.pathname] ?? home + '?' + new URLSearchParams({ info: url.pathname });
}
