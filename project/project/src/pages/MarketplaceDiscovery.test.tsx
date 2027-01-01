import React from 'react';
import { readFileSync } from 'node:fs';
import { act, create } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MarketplacePage from './MarketplacePageDual';
import { getBuyerFacingProductPrice } from '../utils/buyerPrice';
const catalog = vi.hoisted(() => ({ fetch: vi.fn(), fetchCategories: vi.fn(), auth: { user: null as null | { id: string }, profile: null, userRoles: [] as string[] } }));
vi.mock('../utils/marketplaceCatalog', () => ({ fetchMarketplaceCatalog: catalog.fetch }));
vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => catalog.auth }));
vi.mock('../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ order: () => ({ abortSignal: catalog.fetchCategories }) }) }) }) } }));
vi.mock('../components/ProductCard', () => ({ default: ({ product }: any) => <article data-price={getBuyerFacingProductPrice(product)}>{product.title}</article> }));
vi.mock('../components/MarketplaceShelf', () => ({ default: () => null }));
const digital = { id: 'download', title: 'Printable shirt pattern', price: 10, is_digital: true,
  is_active: true, status: 'active', direct_marketplace_listing: true, affiliate_enabled: false, track_inventory: false };
const physical = { ...digital, id: 'shirt', title: 'Storm Chaser T-Shirt', is_digital: false };
beforeEach(() => {
  catalog.fetch.mockReset();
  catalog.fetchCategories.mockReset().mockResolvedValue({ data: [] });
  catalog.auth.user = null;
  catalog.auth.userRoles = [];
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  vi.stubGlobal('sessionStorage', { setItem: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());
describe('digital marketplace discovery', () => {
  it('finds the actual catalog seller name when it is absent from the product title', async () => {
    catalog.fetch.mockResolvedValue([
      { ...physical, profiles: { full_name: 'MareBelle' }, storefront_slug: 'marebelle' },
      { ...digital, profiles: { full_name: 'Other Store' } },
    ]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?q=MareBelle']}><MarketplacePage /></MemoryRouter>); });
    expect(view.root.findAllByType('article').map((row: any) => row.children.join(''))).toEqual([physical.title]);
    act(() => view.unmount());
  });
  it('passes the original catalog price into cards so shipping is deducted once', async () => {
    catalog.fetch.mockResolvedValue([{ ...physical, price: 35, shipping_cost: 5 }]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?q=Storm']}><MarketplacePage /></MemoryRouter>); });
    expect(view.root.findByType('article').props['data-price']).toBe(30);
    act(() => view.unmount());
  });
  it('does not advertise the disabled category on a legacy link', async () => {
    catalog.fetch.mockResolvedValue([]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?category=digital-products']}><MarketplacePage /></MemoryRouter>); });
    expect(JSON.stringify(view.toJSON())).not.toContain('Digital Products');
    expect(JSON.stringify(view.toJSON())).toContain('There are no products listed for sale right now.');
    act(() => view.unmount());
  });
  it('offers a useful seller and local-discovery path when the real public catalog is empty', async () => {
    catalog.fetch.mockResolvedValue([]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter><MarketplacePage /></MemoryRouter>); });
    const html = JSON.stringify(view.toJSON());
    expect(html).toContain('Open a free store');
    expect(html).toContain('/signup?intent=sell');
    expect(html).toContain('Explore local businesses');
    expect(html).toContain('Browse Daily Deals');
    expect(html).not.toContain('Reset filters');
    act(() => view.unmount());
  });
  it('keeps a direct free-store entry even when real products are visible', async () => {
    catalog.fetch.mockResolvedValue([physical]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace']}><MarketplacePage /></MemoryRouter>); });
    const html=JSON.stringify(view.toJSON());
    expect(html).toContain('Open a free store'); expect(html).toContain('/signup?intent=sell'); expect(html).toContain(physical.title);
    expect(html).not.toContain('There are no products listed for sale right now.');
    act(() => view.unmount());
  });
  it('retains reset filters when products exist but the search does not match', async () => {
    catalog.fetch.mockResolvedValue([physical]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?q=not-a-real-product']}><MarketplacePage /></MemoryRouter>); });
    const html = JSON.stringify(view.toJSON());
    expect(html).toContain('No products found.');
    expect(html).toContain('Reset filters');
    expect(html).not.toContain('There are no products listed for sale right now.');
    act(() => view.unmount());
  });
  it('keeps physical listings searchable and excludes any stale digital catalog row', async () => {
    catalog.fetch.mockResolvedValue([digital, physical]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?category=digital-products&q=shirt']}><MarketplacePage /></MemoryRouter>); });
    expect(view.root.findAllByType('article').map((row: any) => row.children.join(''))).toEqual([physical.title]);
    act(() => view.unmount());
  });
  it('keeps an early category selection after category metadata finishes loading', async () => {
    catalog.fetch.mockResolvedValue([{ ...physical, category: 'Clothing' }]);
    let finish!: (response: { data: [] }) => void;
    catalog.fetchCategories.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    let view: any;
    await act(async () => { view = create(<MemoryRouter><MarketplacePage /></MemoryRouter>); });
    const selects = view.root.findAllByType('select');
    const category = selects.find((node: any) => node.findAllByType('option').some((option: any) => option.props.value === 'clothing'));
    expect(category).toBeDefined();
    await act(async () => { category.props.onChange({ target: { value: 'clothing' } }); });
    await act(async () => { finish({ data: [] }); });
    expect(category.props.value).toBe('clothing');
    expect(JSON.stringify(view.toJSON())).toContain(' in Clothing');
    act(() => view.unmount());
  });
  it('does not announce zero products while the catalog is still loading', async () => {
    catalog.fetch.mockReturnValue(new Promise(() => {}));
    let view: any;
    await act(async () => { view = create(<MemoryRouter><MarketplacePage /></MemoryRouter>); });
    expect(JSON.stringify(view.toJSON())).toContain('Loading products');
    expect(JSON.stringify(view.toJSON())).not.toContain('No products found.');
    act(() => view.unmount());
  });
});

it('uses only the shopper catalog on a legacy business-view link, even for an affiliate', async () => {
  catalog.auth.user = { id: 'signed-in-affiliate' };
  catalog.auth.userRoles = ['affiliate'];
  catalog.fetch.mockResolvedValue([physical]);
  let view: any;
  await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?view=business&q=shirt']}><MarketplacePage /></MemoryRouter>); });
  expect(view.root.findByType('article').children.join('')).toBe(physical.title);
  for (const args of catalog.fetch.mock.calls) expect(args[1]).toBe('shopping');
  expect(JSON.stringify(view.toJSON())).not.toMatch(/Business tools|Open Affiliate Marketplace|Top Commission/);
  act(() => view.unmount());
});

describe('local marketplace seller types', () => {
  const seller = { ...physical, id: 'mower', title: 'Used mower', local_seller_type: 'individual',
    fulfillment: { kind: 'pickup', city: 'Ottumwa', state: 'IA', zipCodes: ['52501'] } };
  const business = { ...physical, id: 'trimmer', title: 'New trimmer', local_seller_type: 'business',
    fulfillment: { kind: 'shipping', region: { city: 'Ottumwa', state: 'IA', zip: '52501' } } };
  const remote = { ...seller, id: 'remote', title: 'Remote mower',
    fulfillment: { kind: 'pickup', city: 'Omaha', state: 'NE', zipCodes: ['68102'] } };

  it.each([
    ['', [business.title, seller.title]],
    ['&seller_type=individual', [seller.title]],
    ['&seller_type=business', [business.title]],
  ])('filters matching local listings %s', async (filter, expected) => {
    catalog.fetch.mockResolvedValue([seller, business, remote]);
    let view: any;
    const url = '/marketplace?area=local&city=Ottumwa&state=IA&zip=52501&q=er' + filter;
    await act(async () => { view = create(<MemoryRouter initialEntries={[url]}><MarketplacePage /></MemoryRouter>); });
    expect(view.root.findAllByType('article').map((row: any) => row.children.join('')).sort()).toEqual(expected);
    act(() => view.unmount());
  });

  it('does not put pickup-only listings in nationwide results', async () => {
    catalog.fetch.mockResolvedValue([seller, business]);
    let view: any;
    await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?q=er']}><MarketplacePage /></MemoryRouter>); });
    expect(view.root.findAllByType('article').map((row: any) => row.children.join(''))).toEqual([business.title]);
    act(() => view.unmount());
  });
});

it('widens an old local category link, supports radius, and keeps price sorts', async () => {
  const geoFetch = vi.fn(async (url: string) => ({ok: true, text: async () =>
    url.includes('zcta') ? '52501,41.02,-92.41\n52556,41.00,-91.96\n32801,28.54,-81.38' : 'Ottumwa\tIA\t52501\nFairfield\tIA\t52556\nOrlando\tFL\t32801'}));
  vi.stubGlobal('fetch', geoFetch);
  const offer = (city: string, state: string, zip: string) => ({ kind: 'shipping', region: { city, state, zip } });
  catalog.fetch.mockResolvedValue([
    {...physical, id:'far', title:'Orlando shirt', price:5, category:'Clothing', fulfillment:offer('Orlando','FL','32801')},
    {...physical, id:'near', title:'Fairfield shirt', price:25, category:'Clothing', fulfillment:offer('Fairfield','IA','52556')},
    {...physical, id:'other', title:'Ottumwa keyboard', category:'Electronics', fulfillment:offer('Ottumwa','IA','52501')},
  ]);
  let view: any;
  await act(async () => { view = create(<MemoryRouter initialEntries={['/marketplace?area=local&town_shop=1&city=Ottumwa&state=IA&zip=52501&category=clothing']}><MarketplacePage /></MemoryRouter>); });
  const titles = () => view.root.findAllByType('article').map((row: any) => row.children.join(''));
  expect(titles()).toEqual(['Fairfield shirt', 'Orlando shirt']);
  expect(view.root.findAllByProps({'aria-label':'Shop by area'})).toHaveLength(0);
  await act(async () => view.root.findByProps({'aria-label':'Sort products'}).props.onChange({target:{value:'price-low'}}));
  expect(titles()).toEqual(['Orlando shirt', 'Fairfield shirt']);
  await act(async () => view.root.findByProps({'aria-label':'Shopping distance'}).props.onChange({target:{value:'50'}}));
  expect(titles()).toEqual(['Fairfield shirt']);
  act(() => view.unmount());
});

it('keeps responsive navigation and account controls available at narrow phone widths', () => {
  const publicCss = readFileSync('src/styles/beezio-discovery.css','utf8');
  const townCss = readFileSync('src/components/mainStreetApproved.css','utf8');
  expect(publicCss).toContain('@media(max-width:420px)');
  expect(publicCss).toContain('.discovery-header .discovery-header-actions{grid-column:2;grid-row:1}');
  expect(publicCss).toContain('.discovery-header .discovery-header-area{grid-column:1/-1;grid-row:2');
  expect(townCss).toContain('.main-street-header-links>a:not(.main-street-cart){display:inline-flex!important');
  expect(townCss).toContain('.market.town-main-street .main-street-topnav{overflow-x:auto;white-space:nowrap}');
});
