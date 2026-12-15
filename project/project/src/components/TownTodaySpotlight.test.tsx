import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import TownTodaySpotlight, { type TownTodayListings } from './TownTodaySpotlight';

const location = { city: 'Orlando', state: 'FL', zip: '' };
const image = 'https://example.test/approved-listing.jpg';
const render = (rows: TownTodayListings) => renderToStaticMarkup(<MemoryRouter>
  <TownTodaySpotlight location={location} rows={rows} />
</MemoryRouter>);
it('leads with a real pictured deal and shows the pictured home with contact-only action', () => {
  const output = render({ properties: [{ id: 'home-fixture', title: 'Pictured home', image, href: '/real-estate/home-fixture' }],
    deals: [{ id: 'offer-fixture', title: 'Pictured deal', image, href: '/deals/offer-fixture' }] });
  expect(output).toContain('Pictured home');
  expect(output).toContain('View property &amp; contact');
  expect(output).toContain('/real-estate/home-fixture?city=Orlando&amp;state=FL');
  expect(output.indexOf('Pictured deal')).toBeLessThan(output.indexOf('Pictured home'));
  expect(output).toContain('Featured near you');
  expect(output).not.toContain('Checkout');
});
it('skips expired or unpictured items and never invents a hero', () => {
  expect(render({ properties: [{ id: 'expired', title: 'Old home', image, href: '/real-estate/old', ends: Date.now() - 1000 }],
    products: [{ id: 'unpictured', title: 'Unpictured product', href: '/product/unpictured' }] })).toBe('');
});
