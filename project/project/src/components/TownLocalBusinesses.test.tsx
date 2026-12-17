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
