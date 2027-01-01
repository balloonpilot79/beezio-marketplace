import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server';
import { PassThrough } from 'node:stream';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FrontDoorPage, { BeezioHomeEntry, EntryHeader } from './FrontDoorPage';
import { localFrontDoorCategoryPath, localFrontDoorOptions, localFrontDoorScopePath, localFrontDoorSignupPath } from '../utils/localFrontDoorRouting';
import { SEARCH_APP_ROUTES } from '../../shared/searchMetadata';

vi.mock('../contexts/AuthContextMultiRole', () => ({ useAuth: () => ({ user: null }) }));

const local = vi.hoisted(() => ({ area: null as null | { city: string; state: string; zip: string }, approximate: false }));
vi.mock('../hooks/useResolvedShoppingArea', () => ({ useResolvedShoppingArea: () => local }));
beforeEach(() => { vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-11T13:52:00Z')); });
afterEach(() => { local.area = null; local.approximate = false; vi.restoreAllMocks(); });

const townFeeds = vi.hoisted(() => {
  const activity = {
    owner_user_id: 'christians', description: '', city: 'Ottumwa', state: 'IA', zip: '52501',
    starts_at: '2026-12-07T00:00:00Z', ends_at: '2026-12-20T00:00:00Z', image_url: null,
  };
  const localStore = { slug: 'christians', name: "Christian's Ice Cream", storePath: '/store/christians',
    image: null, businessOwnerId: 'christians', directory: { city: 'Ottumwa', state: 'IA', category: 'Ice cream' } };
  return {
    stores: [localStore, { ...localStore, slug: 'other-town', businessOwnerId: 'other-town', name: 'Out-of-town shop', directory: { ...localStore.directory, city: 'Pella' } }],
    events: [
      { ...activity, id: 'jingle', title: 'Jingle Bell Bash', event_type: 'business' },
      { ...activity, id: 'winterfest', title: 'Ottumwa WinterFest', event_type: 'community' },
      { ...activity, id: 'unrelated', title: 'Not an Ottumwa event', city: 'Pella', zip: '50219', event_type: 'business' },
    ],
    deal: { ...activity, id: 'cake', title: 'Christmas Tree Cake Blitz', placement: 'daily_deal', starts_at: '2020-01-01T00:00:00Z', ends_at: '2099-12-20T00:00:00Z' },
  };
});
vi.mock('../hooks/usePublicStores', () => ({ usePublicStores: () => ({ stores: townFeeds.stores, loading: false, error: false }) }));
vi.mock('../hooks/useBusinessActivity', () => ({
  useBusinessActivity: (kind: string) => ({ rows: kind === 'events' ? townFeeds.events : [townFeeds.deal], loading: false, failed: false }),
}));
vi.mock('../hooks/useMarketplaceOffers', () => ({ useMarketplaceOffers: () => ({ offers: [], error: false }) }));
vi.mock('../components/ActivityShareButton', () => ({ default: () => null }));

function renderWithHighlights(location = "/") {
  return new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    const buffers: Buffer[] = [];
    output.on('data', (data: Buffer) => buffers.push(data));
    output.on('end', () => resolve(Buffer.concat(buffers).toString().replaceAll("<!-- -->", "")));
    output.on('error', reject);
    const { pipe } = renderToPipeableStream(
      <StaticRouter location={location}><BeezioHomeEntry townHome={<p>Town home</p>} /></StaticRouter>,
      { onAllReady: () => { pipe(output); }, onError: reject },
    );
  });
}

const render = (location: string) => renderToStaticMarkup(
  <StaticRouter location={location}><EntryHeader townStyle={location === "/"} /><FrontDoorPage /></StaticRouter>
);

describe('Beezio public entry', () => {
  it('links to the three separate doors, keeping the existing community page available', () => {
    const html = render('/');
    expect(html).toContain('Marketplace');
    expect(html).toContain('Bringing Business Back to Main Street.');
    expect(html).toContain('Shop Local. Sell Everywhere.');
    expect(html).toContain('Open a free store');
    expect(html).toContain('Earn on Beezio');
    for (const path of ['marketplace', 'sell', 'earn']) expect(html).toContain('href="/' + path + '"');
  });
  it('keeps a direct national marketplace and free-store path even without location or product inventory', () => {
    const html=render('/'); expect(html).toContain('Browse the marketplace'); expect(html).toContain('href="/marketplace?area=nationwide"'); expect(html).toContain('href="/signup?intent=sell"');
  });
  it('offers instant opt-in location and labels the national image without presenting Christian as local', () => {
    const html=render('/');
    expect(html).toContain('Use my location');
    expect(html).toContain('Only your chosen town is remembered');
    expect(html).toContain('Example Main Street · Homestead, FL');
    expect(html).toContain('/daytona-market/homestead-cc.webp');
    expect(html).not.toContain('christiansicecream');
    expect(html).not.toContain('Featured Businesses');
  });
  it('preserves recruitment and community account paths in the bright homepage', () => {
    const html = render('/?recruit=example&ambassador=ABC123');
    expect(html).toContain('href="/signup?intent=sell&amp;ambassador=ABC123&amp;recruit=example"');
    expect(html).toContain('href="/signup?intent=community&amp;ambassador=ABC123&amp;recruit=example"');
    expect(localFrontDoorSignupPath('sell', { city: 'Ottumwa', state: 'IA', zip: '52501' }, 'recruit=example'))
      .toBe('/signup?intent=sell&recruit=example&city=Ottumwa&state=IA&zip=52501');
  });
  it('uses compact discovery navigation and keeps each local category destination', () => {
    local.area = { city: 'Ottumwa', state: 'IA', zip: '52501' };
    const html = render('/#site-index');
    expect(html).toContain('discovery-header');
    expect(html).toContain('aria-label="Search Beezio products"');
    expect(html).toContain('id="discovery-home-title"');
    const grid = html.match(/<div[^>]*aria-label="Shop and discover"[^>]*>(.*?)<\/div>/)?.[1] || '';
    expect(grid).toContain('Daily Deals');
    expect(grid).toContain('Shop Local');
    expect(grid).toContain('Marketplace');
    expect(grid).toContain('Things to Do');
    expect(grid).toContain('href="/national-deals#travel-deals"');
    expect(grid).not.toContain('Earn');
    expect(html).not.toContain('Explore the town');
    expect(localFrontDoorScopePath('local', local.area, 'ref=Partner_1', 'ice cream'))
      .toBe('/marketplace?area=local&town_shop=1&q=ice+cream&ref=Partner_1&city=Ottumwa&state=IA&zip=52501');
    expect(localFrontDoorScopePath('nationwide', local.area, 'ref=Partner_1'))
      .toBe('/marketplace?area=nationwide&ref=Partner_1');
  });
  it('keeps a local category visible even without location, then resumes the selection after choosing', () => {
    const html = render('/');
    expect(html).toContain('Choose your town or ZIP');
    expect(html).toContain('href="/?changeLocation=1&amp;localNext=events"');
    expect(localFrontDoorCategoryPath('events', { city: 'Ottumwa', state: 'IA', zip: '52501' }, 'ref=localAffiliate'))
      .toBe('/events?ref=localAffiliate&city=Ottumwa&state=IA&zip=52501');
    expect(localFrontDoorCategoryPath('https://example.com', { city: 'Ottumwa', state: 'IA', zip: '52501' })).toBeNull();
  });
  it('shows the detected city and scopes the local links without sending the visitor away', () => {
    local.area = { city: 'Ottumwa', state: 'IA', zip: '52501' };
    local.approximate = true;
    const html = render('/#site-index');
    expect(html).toContain('Ottumwa, IA');
    expect(html).toContain('Showing results near');
    expect(html).toContain('href="/home?city=Ottumwa&amp;state=IA&amp;zip=52501"');
    expect(html).toContain('href="/marketplace?area=local&amp;town_shop=1&amp;city=Ottumwa&amp;state=IA&amp;zip=52501"');
    expect(html).toContain('href="/home?changeLocation=1&amp;city=Ottumwa&amp;state=IA&amp;zip=52501"');
  });
  it('retains local highlights in the site-index fallback', async () => {
    local.area = { city: 'Ottumwa', state: 'IA', zip: '52501' };
    const html = await renderWithHighlights("/#site-index");
    for (const text of ['Marketplace', 'Daily Deals', 'Christmas Tree Cake Blitz',
      'Upcoming Events', 'Ottumwa WinterFest', 'Godfrey’s Ale House', 'Local businesses',
      "Christian&#x27;s Ice Cream", 'Find local stores']) {
      expect(html).toContain(text);
    }
    const shop = html.indexOf('discovery-home-title');
    const deals = html.indexOf('front-daily-deals');
    const featured = html.indexOf('featured-business-heading');
    const events = html.indexOf('Upcoming Events');
    expect(shop).toBeLessThan(deals);
    expect(deals).toBeLessThan(featured);
    expect(featured).toBeLessThan(events);
    expect(html).not.toContain('Earn 50% Referrals');
    expect(html).not.toContain('Jingle Bell Bash'); // Already started, even with an incorrectly late end.
    expect(html).not.toContain('Out-of-town shop');
    expect(html).not.toContain('Not an Ottumwa event');
    expect(html).toContain('href="/marketplace?area=local&amp;town_shop=1&amp;city=Ottumwa&amp;state=IA&amp;zip=52501"');
  });
  it('retains verified Des Moines highlights in the site-index fallback', async () => {
    local.area = { city: 'Des Moines', state: 'IA', zip: '50309' };
    const html = await renderWithHighlights("/#site-index");
    for (const text of ['Half-price pizza', 'Court Avenue Restaurant', 'Local businesses', 'Christkindlmarket Des Moines']) {
      expect(html).toContain(text);
    }
    for (const path of ['?feed=deals', '?feed=events', '?view=directory#businesses']) {
      expect(html).toContain('/directory/ia/des-moines' + path);
    }
    expect(html).not.toContain('Ottumwa WinterFest');
  });
  it.each([['Des Moines', 'IA', 'des-moines'], ['Daytona Beach', 'FL', 'daytona-beach']])(
    'mounts the approved %s feed from the regular homepage',
    async (city, state, slug) => {
      local.area = { city, state, zip: '' };
      local.approximate = true;
      const html = await renderWithHighlights();
      expect(html).toContain('data-town="' + slug + '"');
      expect(html).not.toContain('discovery-home-title');
    },
  );
  it('routes new sellers to free directory onboarding and existing specialist workflows', () => {
    const html = render('/sell');
    expect(html).toContain('Beezio. It’s your store.');
    expect(html).toContain('href="/signup?intent=community"');
    expect(html).toContain('href="/signup?intent=sell"');
    expect(html).toContain('href="#business-plans"');
    expect(html).not.toContain('$29/month');
    expect(html).not.toContain('$99/month');
    expect(html).toContain('href="/pricing"');
    expect(html).toContain('check the current plan and availability');
    expect(html).toContain('href="/sellers"');
  });
  it('puts selling and local advertising first without marketing old referral programs', () => {
    const html = render('/earn');
    expect(html).toContain('Sell something of your own');
    expect(html).toContain('Bring your business online');
    expect(html).toContain('href="/signup?intent=sell"');
    expect(html).toContain('optional advertising');
    expect(html).toContain('Beezio Main Street Community Partners');
    expect(html).toContain('/account/signup?next=%2Faccount%3Ftab%3Dambassador');
    expect(html).toContain('support@beezio.co');
    expect(html).not.toContain('href="/affiliate/products"');
    expect(html).not.toContain('Earn 50%');
    expect(html).not.toContain('href="/signup?role=influencer"');
    expect(html).not.toContain('href="/signup?role=affiliate"');
    expect(html).not.toContain('every sale');
  });
  it('keeps public entry paths out of storefront lookup on direct requests', () => {
    for (const path of ['sell', 'earn', 'directory', 'pricing', 'plans', 'promoters']) expect(SEARCH_APP_ROUTES.has(path)).toBe(true);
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
      : location.includes('city=') || location.includes('changeLocation=') ? 'Town home' : 'Marketplace';
    expect(html).toContain(expected);
  },
);
