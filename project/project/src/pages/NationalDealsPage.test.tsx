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
  it('pins an active exact offer, renders a merchant CTA, attribution, and its national share path', () => {
    on('2026-12-20T18:00:00Z');
    const root = render('/national-deals?coupon=dunkin-six-meal');
    expect(root.root.findAllByType('li')).toHaveLength(5);
    const first = root.root.findAllByType('li')[0];
    expect(first.props.id).toBe('coupon-dunkin-six-meal');
    expect(first.findAllByType('img')).toHaveLength(2);
    const links = first.findAllByType('a').map(link => link.props.href);
    expect(links.some(link => link.startsWith('https://news.dunkindonuts.com/'))).toBe(true);
    expect(links.some(link => link.startsWith('https://commons.wikimedia.org/'))).toBe(true);
    expect(first.findAll(node => node.props.path === '/national-deals?coupon=dunkin-six-meal')).toHaveLength(1);
  });
  it('tells an expired exact-link visitor and only renders still-current offers', () => {
    on('2026-12-26T18:00:00Z');
    const root = render('/national-deals?coupon=wendys-friday-fries');
    expect(root.root.findAllByType('li').map(li => li.props.id)).toEqual(['coupon-mcd-medium-fries', 'coupon-dunkin-six-meal']);
    expect(JSON.stringify(root.toJSON())).toContain('That offer is no longer listed.');
  });
  it('keeps the exact-link message and navigation when no coupon remains', () => {
    on('2027-01-02T18:00:00Z');
    const root = render('/national-deals?coupon=crabby-holiday-voucher');
    const json = JSON.stringify(root.toJSON());
    expect(json).toContain('That offer is no longer listed.');
    expect(json).toContain('No dated restaurant offers are currently listed.');
    expect(json).toContain('Fuel, shopping & entertainment');
    expect(root.root.findAllByType('a').map(link => link.props.href)).toContain('https://www.gasbuddy.com/');
    expect(root.root.findAllByType('img').some(image => image.props.src === '/deal-art/shared-savings-v1/fuel.webp')).toBe(true);
    expect(root.root.findAllByType('a').map(link => link.props.href)).toContain('/deals');
  });
});
