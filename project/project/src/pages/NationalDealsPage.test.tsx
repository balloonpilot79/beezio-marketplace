import { act, create } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NationalDealsPage from './NationalDealsPage';
import { legacyNationalCouponTarget } from '../utils/nationalDealLinks';

vi.mock('../components/layout/PublicLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
afterEach(() => vi.restoreAllMocks());

const render = (path: string) => {
  let root!: ReturnType<typeof create>;
  act(() => { root = create(<MemoryRouter initialEntries={[path]}><NationalDealsPage /></MemoryRouter>); });
  return root;
};
const on = (date: string) => vi.spyOn(Date, 'now').mockReturnValue(Date.parse(date));

describe('national merchant coupons', () => {
  it('translates legacy exact and section links, but does not redirect local browsing', () => {
    expect(legacyNationalCouponTarget('?city=Daytona+Beach&state=FL&tag=restaurants&coupon=dunkin-six-meal', '')).toBe('/national-deals?coupon=dunkin-six-meal');
    expect(legacyNationalCouponTarget('?city=Daytona+Beach&state=FL', '#national-coupons')).toBe('/national-deals');
    expect(legacyNationalCouponTarget('?city=Daytona+Beach&state=FL&tag=restaurants', '')).toBeNull();
    expect(legacyNationalCouponTarget('?offer=crabby-holiday-voucher', '')).toBeNull();
  });
  it('retains exact active offers without approved art and renders their official source and share path', () => {
    on('2026-12-20T18:00:00Z');
    const root = render('/national-deals?coupon=dunkin-six-meal');
    expect(root.root.findAllByType('li').filter(li=>String(li.props.id||'').startsWith('coupon-'))).toHaveLength(2);
    expect(root.root.findAllByType('li').filter(li=>li.props['data-official-restaurant-source'])).toHaveLength(3);
    const first = root.root.findAllByType('li').find(li=>li.props['data-official-restaurant-source']==='dunkin-six-meal')!;
    expect(first).toBeDefined();
    expect(first.findAllByType('img')).toHaveLength(0);
    const links = first.findAllByType('a').map(link => link.props.href);
    expect(links.some(link => link.startsWith('https://news.dunkindonuts.com/'))).toBe(true);
    expect(links.some(link => link.startsWith('https://commons.wikimedia.org/'))).toBe(false);
    expect(first.findAll(node => node.props.path === '/national-deals?coupon=dunkin-six-meal')).toHaveLength(1);
  });
  it('tells an expired exact-link visitor and only renders still-current offers', () => {
    on('2026-12-26T18:00:00Z');
    const root = render('/national-deals?coupon=wendys-friday-fries');
    expect(root.root.findAllByType('li').filter(li=>String(li.props.id||'').startsWith('coupon-')).map(li => li.props.id)).toEqual(['coupon-mcd-medium-fries']);
    expect(root.root.findAllByType('li').some(li=>li.props['data-official-restaurant-source']==='dunkin-six-meal')).toBe(true);
    expect(JSON.stringify(root.toJSON())).toContain('That offer is no longer listed.');
  });
  it('keeps the exact-link message and navigation when no coupon remains', () => {
    on('2027-04-02T18:00:00Z');
    const root = render('/national-deals?coupon=crabby-holiday-voucher');
    const json = JSON.stringify(root.toJSON());
    expect(json).toContain('That offer is no longer listed.');
    expect(json).toContain('No dated restaurant offers are currently listed.');
    expect(json).toContain('Fuel, shopping & entertainment');
    expect(root.root.findAllByType('a').map(link => link.props.href)).toContain('https://www.gasbuddy.com/');
    expect(root.root.findAllByType('a').some(link=>String(link.props.href||'').includes('pilotcompany.com'))).toBe(true);
    expect(root.root.findAllByType('a').map(link => link.props.href)).toContain('/deals');
  });
});

it('shows verified dated fast-food coupons through March with the verified merchant logo',()=>{
 on('2026-12-30T12:00:00Z');const root=render('/national-deals');
 const card=root.root.findAllByType('li').find(li=>li.props.id==='coupon-mcd-breakfast-sandwich');
 expect(card).toBeDefined();expect(card!.findAllByType('img')[0].props.src).toBe('/deal-art/approved-merchants/mcdonalds.png');
 expect(JSON.stringify(root.toJSON())).toContain('Mar 31, 2027');
});

it('renders Dollywood photo, holds wrong-location Topgolf visual with source link, and offers regional browsing',()=>{
 on('2026-12-31T13:52:00Z');const root=render('/national-deals');
 const dolly=root.root.findAllByType('article').find(n=>n.props['data-destination-offer']==='pigeon-forge-dollywood-pass-2027');
 expect(dolly!.findAllByType('img').some(n=>n.props.src.endsWith('dollywood-eagle.webp'))).toBe(true);
 expect(root.root.findAllByType('article').some(n=>n.props['data-destination-offer']==='west-des-moines-topgolf-daly-2027')).toBe(false);
 const topgolf=root.root.findByProps({'data-attraction-source':'west-des-moines-topgolf-daly-2027'});
 expect(topgolf.findAllByType('img')).toHaveLength(0);
 expect(topgolf.findAllByType('a').some(n=>n.props.href==='https://topgolf.com/us/des-moines/')).toBe(true);
 const select=root.root.findByProps({'aria-label':'Explore by region'});act(()=>select.props.onChange({currentTarget:{value:'Midwest'}}));
 expect(root.root.findAllByType('article').some(n=>n.props['data-destination-offer']==='pigeon-forge-dollywood-pass-2027')).toBe(false);
 expect(root.root.findAllByType('article').some(n=>n.props['data-destination-offer']==='chicago-field-museum-museums-for-all')).toBe(true);
});

it('renders the new Northeast and West regional offers, photos and exact share paths',()=>{
 on('2026-12-31T15:15:00Z');const root=render('/national-deals');
 const select=root.root.findByProps({'aria-label':'Explore by region'});
 const regional=(region:string)=>act(()=>select.props.onChange({currentTarget:{value:region}}));
 const cards=()=>root.root.findAllByType('article').filter(n=>n.props['data-destination-offer']);
 regional('Northeast');
 expect(cards().map(n=>n.props['data-destination-offer']).sort()).toEqual(['boston-citypass-four-attractions','boston-museum-science-ebt-wic','philadelphia-citypass-c3']);
 const boston=cards().find(n=>n.props['data-destination-offer']==='boston-citypass-four-attractions')!;
 expect(boston.findAllByType('img').some(n=>n.props.src.endsWith('boston-aquarium-citypass.webp'))).toBe(true);
 expect(boston.findAllByType('a').some(n=>n.props.href==='https://www.citypass.com/boston')).toBe(true);
 expect(boston.findAll(n=>n.props.path==='/national-deals?coupon=boston-citypass-four-attractions')).toHaveLength(1);
 regional('West');
 expect(cards().map(n=>n.props['data-destination-offer'])).toEqual(expect.arrayContaining(['seattle-citypass-five-attractions','san-diego-citypass-seaworld-three','monterey-bay-aquarium-museums-for-all']));
 expect(cards().some(n=>n.props['data-destination-offer']==='boston-citypass-four-attractions')).toBe(false);
});
