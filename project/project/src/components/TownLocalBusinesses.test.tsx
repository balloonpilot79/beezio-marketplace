import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import TownLocalBusinesses from './TownLocalBusinesses';
import type { PublicStore } from '../hooks/usePublicStores';

vi.mock('../utils/townHomepageMedia', () => ({
  townHomepageBusinesses: (stores: PublicStore[], town: { city: string; state: string }) =>
    stores.filter(store => store.directory?.city === town.city && store.directory?.state === town.state),
}));

const location = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const shop = (slug: string, name: string, cover?: string, city = location.city): PublicStore => ({
  slug, name, cover, image: null, businessOwnerId: slug, storePath: '/store/' + slug,
  directory: { city, state: 'IA', category: 'Restaurants' } as PublicStore['directory'],
});

it('renders local photos first and honest illustrated entries for shops without photos', () => {
  const page = renderToStaticMarkup(<MemoryRouter><TownLocalBusinesses location={location} stores={[
    shop('local-cafe', 'Local Café', '/placeholder.png'),
    shop('ice-cream', 'Ice Cream Shop', '/photos/shop.jpg'),
    shop('elsewhere', 'Not in town', '/photos/wrong.jpg', 'Pella'),
  ]} /></MemoryRouter>);
  expect(page.indexOf('Ice Cream Shop')).toBeLessThan(page.indexOf('Local Café'));
  expect(page).toContain('src="/photos/shop.jpg"');
  expect(page).toContain('data-street-art="dining"');
  expect(page).toContain('/store/local-cafe');
  expect(page).not.toMatch(/placeholder|Not in town|wrong\.jpg/);
});

it('does not make empty storefront cards for an empty list', () => {
  expect(renderToStaticMarkup(<MemoryRouter><TownLocalBusinesses location={location} stores={[]} /></MemoryRouter>)).toBe('');
});

it('shows claimed retail first, real directory entries only, and exact detail links', () => {
  const first = shop('local-shop','Claimed Shop','/photos/shop.jpg');
  first.directory!.category = 'retail';
  const row = (id:string,name:string,city='Ottumwa',category='retail') => ({
    id,name,address:{city,region:'IA',line1:'123 Main St'},category,page:1,
  } as import('../utils/openStreetMapDirectory').MapBusiness);
  const page = renderToStaticMarkup(<MemoryRouter><TownLocalBusinesses location={location} stores={[first]}
    category="retail" photosOnly directoryPath="/directory/ia/ottumwa" limit={4}
    directoryHighlights={[row('node-1','Claimed Shop'),row('node-2','Real Shop'),row('node-3','Other Town','Pella'),
      row('node-4','Known Claim'),row('node-5','A restaurant','Ottumwa','restaurants'),row('node-6','Second Shop')]}
    claimedStorePaths={new Map([['node-4',null]])}/></MemoryRouter>);
  expect(page.indexOf('Claimed Shop')).toBeLessThan(page.indexOf('Real Shop'));
  expect(page).toContain('/directory/ia/ottumwa/node-2?category=retail&amp;page=1');
  expect(page).toContain('Directory listing');
  expect(page).toContain('OpenStreetMap contributors');
  expect(page.match(/Claimed Shop/g)?.length).toBeGreaterThan(0);
  expect(page).not.toMatch(/Other Town|Known Claim|A restaurant|node-1\?|data-street-art/);
  expect(page).toContain('Second Shop');
});

it('links empty dining highlights to filtered real directory', () => {
  const page=renderToStaticMarkup(<MemoryRouter><TownLocalBusinesses location={location} stores={[]} photosOnly
    category="restaurants" directoryPath="/directory/ia/ottumwa" directoryHighlights={[]}/></MemoryRouter>);
  expect(page).toContain('/directory/ia/ottumwa?view=directory&amp;category=restaurants#businesses');
  expect(page).not.toContain('data-town-directory-listing');
});
