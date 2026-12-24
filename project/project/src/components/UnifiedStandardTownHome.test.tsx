import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UnifiedStandardTownHome from './UnifiedStandardTownHome';

vi.mock('../hooks/usePublicStores', () => ({ usePublicStores: () => ({ stores: [] }) }));
vi.mock('../hooks/useTownFeatured', () => ({ useTownFeatured: () => [] }));
vi.mock('../hooks/useTownNearbyGeo', () => ({ useTownNearbyGeo: () => null }));
vi.mock('../hooks/useBusinessActivity', () => ({ useBusinessActivity: () => ({ rows: [], loading: false }) }));
vi.mock('../hooks/useShoppingArea', () => ({ browseShoppingArea: vi.fn() }));
vi.mock('../utils/homeShoppingArea', () => ({ findShoppingAreas: vi.fn() }));
vi.mock('./HomeLocalOffers', () => ({
  default: () => <section>Native offer</section>,
  useHomeLocalOffers: () => ({ deals: [], products: [], loading: false }),
  useLocalFulfillment: () => null,
}));
vi.mock('./TownSpecials', () => ({
  TownSpecials: ({ native }: { native?: React.ReactNode }) => native ? <section>{native}</section> : null,
  useTownDiscoverySpecials: () => ({ specials: { active: [] }, nearbyGroups: [], loading: false }),
}));
vi.mock('./BusinessPromotions', () => ({ LocalPromotions: () => null }));
vi.mock('./EditorialLocalEvents', () => ({ EditorialEventCard: () => null, selectEditorialEvents: () => [] }));
vi.mock('./TownNearbyEditorial', () => ({ default: () => null }));
vi.mock('./TownNearbyInventory', () => ({ default: () => null }));
vi.mock('./BusinessActivityCards', () => ({ default: () => null }));
vi.mock('./ActivityShareButton', () => ({ default: () => null }));
vi.mock('../utils/townHomepageMedia', () => ({ townHomepageBusinesses: () => [], townCityKey: (name: string) => name.toLowerCase() }));

const location = { city: 'Pella', state: 'IA', zip: '50219' };
const directoryPath = '/directory/ia/pella?view=directory#businesses';
function render(withDeal = false, town = location) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={['/directory/ia/pella?ref=demo123']}>
    <UnifiedStandardTownHome location={town} directoryPath={town === location ? directoryPath : '/directory/ia/unlisted-town'} fallbackDeals={withDeal ? <p>Approved local deal</p> : undefined}
      marketplacePicks={<p>Sample picks slot</p>}>
      <p>Classified listing slot</p>
    </UnifiedStandardTownHome>
  </MemoryRouter>);
}

describe('standard town entry', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-17T12:00:00Z')); });
  afterEach(() => vi.useRealTimers());
  it('does not invent content for towns without reviewed or native offers', () => {
    expect(render(false, { city: 'Unlisted Town', state: 'IA', zip: '50000' })).toContain('No photo-backed specials are featured yet.');
  });
  it('preserves the common town section order and keeps Marketplace options scoped', () => {
    const page = render();
    for (const text of ['Shop Marketplace','Sell an item','Earn with Beezio','Advertise locally','Change town or ZIP']) expect(page).toContain(text);
    expect(page).toContain('/marketplace?area=local&amp;town_shop=1&amp;city=Pella&amp;state=IA&amp;zip=50219&amp;ref=demo123');
    expect(page).toContain('/directory/ia/pella?view=directory&amp;ref=demo123#businesses');
    expect(page).toMatch(/href="\/directory\/ia\/pella\/deals\?ref=demo123"[^>]*>See all daily deals/);
    expect(page).toContain('href="/national-deals?ref=demo123"');
    expect(page).not.toContain('McDonald’s');
    const ordered = ['>Daily Deals<','National coupons','>Lodging<','Places to stay','Homes, Land, Cars, Trucks &amp; Rentals','Classified listing slot','Around Pella','>Upcoming Events<','>Shop Local Storefronts<','Sample picks slot','For everyday sellers','For local businesses'];
    let cursor = page.indexOf('town-home-board');
    for(const marker of ordered) {
      const next = page.indexOf(marker,cursor+1);
      expect(next,marker).toBeGreaterThan(cursor);
      cursor = next;
    }
    expect(page).toContain('town-sunlight');
    expect(page).toContain('Discover <span>Pella Local</span>');
    expect(page).not.toContain('editorial-sun-photo town-approved-photo');
    expect(page).toContain('Town categories');
    expect(page).toContain('Explore Pella');
    expect(page).not.toMatch(/See (more|fewer) cards/i);
    expect(page).toContain('/directory/ia/pella/deals?ref=demo123');
    expect(page).toContain('/directory/ia/pella/events?ref=demo123');
    expect(page).toContain('category=rentals');
    const lodging = page.split('>Lodging<')[1].split('Homes, Land, Cars, Trucks')[0];
    expect(lodging).toContain('q=hotel');
    const inventory = page.split('Homes, Land, Cars, Trucks')[1].split('Classified listing slot')[0];
    expect(inventory).toContain('category=rentals');
    expect(inventory).not.toContain('Places to stay');
    expect(inventory).not.toContain('q=hotel');
  });
  it('shows verified source-linked events in the Main Street shelf using a labeled calendar graphic', () => {
    vi.setSystemTime(new Date('2026-12-24T00:00:00Z'));
    const page = render();
    const shelf = page.split('>Upcoming Events<')[1].split('>Shop Local Storefronts<')[0];
    expect(shelf).toContain('Downtown Pella Chocolate Walk');
    expect(shelf).toContain('Beezio calendar graphic');
    expect(shelf).toContain('https://visitpella.com/events/chocolate_walk/2027-01-30');
    expect(shelf).toContain('/directory/ia/pella/events/downtown-chocolate-walk-2027?ref=demo123');
    expect(shelf).not.toContain('Gatlinburg Winter Magic');
    expect(shelf).not.toContain('<img');
    expect(shelf).not.toContain('Browse the full local events list for dates and details.');
  });
  it('keeps reviewed picks specific to the city and expires the event automatically', () => {
    vi.setSystemTime(new Date('2026-12-24T00:00:00Z'));
    expect(render(false, { city: 'Unlisted Town', state: 'IA', zip: '50000' })).not.toContain('Downtown Pella Chocolate Walk');
    vi.setSystemTime(new Date('2027-02-01T00:00:00Z'));
    expect(render()).not.toContain('Downtown Pella Chocolate Walk');
  });
  it('uses the existing native deal slot rather than incorrectly showing empty local deals', () => {
    const page = render(true);
    expect(page).toContain('Approved local deal');
    expect(page).not.toContain('No photo-backed specials are featured yet.');
  });
});
