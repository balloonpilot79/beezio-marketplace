import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import TownDirectDealsPage from './TownDirectDealsPage';

vi.mock('../components/layout/PublicLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('../components/ActivityShareButton', () => ({ default: () => null }));
vi.mock('../lib/visitorConversionAnalytics', () => ({ trackVisitorAction: vi.fn() }));
vi.mock('../../shared/townDirectDeals', () => ({ townDirectDeals: (state: string, city: string) => ({
  area: { city: city === 'ottumwa' ? 'Ottumwa' : 'Daytona Beach', state: state.toUpperCase() },
  path: `/directory/${state}/${city}/deals`, townPath: `/directory/${state}/${city}`,
  deals: (city === 'ottumwa' ? [{ id: 'fuel-test', merchant: 'Example Fuel', offer: 'Example 10 cents off', art: '10¢/gal', kind: 'fuel' }, { id: 'grocery-test', merchant: 'Example Grocery', offer: 'Example grocery coupon', art: '$2 off', kind: 'grocery' }] : [{ id: 'dinner-test', merchant: 'Example Daytona Restaurant', offer: 'Example dinner coupon', art: '$5 off', kind: 'restaurant' },{id:'west-des-moines-topgolf-daly-2027',merchant:'Topgolf',offer:'Example held source link',art:'$5 off',kind:'attraction'}]).map(row => ({ ...row, terms: 'Synthetic test fixture only.', url: 'https://example.com/offer', sharePath: `/directory/${state}/${city}/deals/${row.id}` })),
}) }));

const render = (path: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><Routes><Route path="/directory/:state/:city/deals" element={<TownDirectDealsPage/>}/><Route path="/directory/:state/:city/deals/:id" element={<TownDirectDealsPage/>}/></Routes></MemoryRouter>);
describe('town coupon browser', () => {
  it('shows only selected town merchant offers and uses visual savings card', () => {
    const ia = render('/directory/ia/ottumwa/deals?merchant=example%20fuel');
    expect(ia).toContain('Want your business promoted?'); expect(ia).toContain('mailto:support@beezio.co?subject=Promote%20my%20business%20in%20Ottumwa%2C%20IA');
    expect(ia).toContain('Choose a business'); expect(ia).toContain('Example 10 cents off');
    expect(ia).toContain('More verified offers'); expect(ia).not.toContain('Example grocery coupon'); expect(ia).not.toContain('Example dinner coupon');
    const fl = render('/directory/fl/daytona-beach/deals');
    expect(fl).toContain('Example dinner coupon');expect(fl).toContain('More verified offers');expect(fl).not.toContain('Example 10 cents off');
  });
  it('keeps held attraction offer as secondary link rather than a text-only promotional tile',()=>{
    const html=render('/directory/fl/daytona-beach/deals?merchant=topgolf');
    expect(html).toContain('data-attraction-source="west-des-moines-topgolf-daly-2027"');
    expect(html).toContain('Official offer');
    expect(html).not.toContain('id="offer-west-des-moines-topgolf-daly-2027"');
    const detail=render('/directory/fl/daytona-beach/deals/west-des-moines-topgolf-daly-2027');
    expect(detail).toContain('Example held source link');expect(detail).toContain('Get the deal');
  });
  it('does not fall back to other merchants when selected store has no offer', () => {
    const html = render('/directory/fl/daytona-beach/deals?merchant=example%20fuel');
    expect(html).toContain('No verified current coupons for this business');expect(html).not.toContain('Example dinner coupon');
  });
});
