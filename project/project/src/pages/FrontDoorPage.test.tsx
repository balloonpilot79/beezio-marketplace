import { renderToStaticMarkup } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import FrontDoorPage, { BeezioHomeEntry, EntryHeader } from './FrontDoorPage';
import { SEARCH_APP_ROUTES } from '../../shared/searchMetadata';

vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null }) }));

const render = (location: string) => renderToStaticMarkup(
  <StaticRouter location={location}><EntryHeader /><FrontDoorPage /></StaticRouter>
);

describe('Beezio public entry', () => {
  it('links to the three separate doors, keeping the existing community page available', () => {
    const html = render('/');
    expect(html).toContain('Shop Local &amp; National');
    expect(html).toContain('List &amp; Sell Free');
    expect(html).toContain('Earn 50% Referrals');
    for (const path of ['marketplace', 'sell', 'earn', 'home']) expect(html).toContain('href="/' + path + '"');
  });
  it('routes new sellers to free directory onboarding and existing specialist workflows', () => {
    const html = render('/sell');
    expect(html).toContain('href="/signup?intent=community"');
    expect(html).toContain('href="/business/listings?kind=property"');
    expect(html).toContain('href="/business/listings?kind=vehicle"');
    expect(html).toContain('href="/sellers"');
  });
  it('limits the 50% promise to qualifying subscription payments', () => {
    const html = render('/earn');
    expect(html).toContain('qualifying subscription payments');
    expect(html).toContain('href="/signup?role=influencer"');
    expect(html).not.toContain('every sale');
  });
  it('keeps public entry paths out of storefront lookup on direct requests', () => {
    for (const path of ['sell', 'earn', 'directory']) expect(SEARCH_APP_ROUTES.has(path)).toBe(true);
  });
});

it.each(['/', '/?ref=Beezio_1', '/?city=Ottumwa&state=IA', '/?changeLocation=1', '/directory/ia/ottumwa'])(
  'constructs the route tree safely and preserves the selected landing view at %s',
  (location) => {
    const html = renderToStaticMarkup(<StaticRouter location={location}><Routes>
      <Route path="/" element={<BeezioHomeEntry townHome={<p>Town home</p>} />} />
      <Route path="/directory/:state/:city" element={<p>Featured Town Offers</p>} />
    </Routes></StaticRouter>);
    const expected = location.startsWith('/directory/') ? 'Featured Town Offers'
      : location.includes('city=') || location.includes('changeLocation=') ? 'Town home' : 'Shop Local &amp; National';
    expect(html).toContain(expected);
  },
);
