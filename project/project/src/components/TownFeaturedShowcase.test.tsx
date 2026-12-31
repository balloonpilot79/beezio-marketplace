import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { TownFeaturedShowcase } from './TownFeaturedShowcase';
import type { PublicStore } from '../hooks/usePublicStores';

const state = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('../hooks/useBusinessActivity', () => ({ useBusinessActivity: () => ({ rows: state.rows }) }));
vi.mock('../hooks/usePublicStores', () => ({ usePublicStores: () => ({ stores: [] }) }));
vi.mock('../utils/townHomepageMedia', () => ({ townCityKey: (city: string) => city.trim().toLowerCase() }));
vi.mock('../lib/supabase', () => ({ supabaseUrl: 'https://example.com' }));
vi.mock('./ActivityShareButton', () => ({ default: () => null }));
const town = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const store: PublicStore = {
  slug: 'christiansicecream', storePath: '/store/christiansicecream', name: 'Christian’s Ice Cream', businessOwnerId: 'pilot',
  image: 'https://example.com/photo.jpg',
};
const row = { id: 'promo', owner_user_id: 'pilot',state: 'IA', city: 'Ottumwa', image_url: 'https://example.com/photo.jpg' };
function render(rows: Record<string, unknown>[], editorial = true) {
  state.rows = rows;
  return renderToStaticMarkup(<MemoryRouter><TownFeaturedShowcase location={town} stores={[store]} showEmpty
    editorialOwnerId="pilot" editorialSlot={editorial && <section>Free editorial card</section>} /></MemoryRouter>);
}
describe('separate editorial versus entitled feature', () => {
  it('shows only editorial without implying a paid placement when a row is ineligible', () => {
    const page = render([{ ...row, directory_spotlight_eligible: false }]);
    expect(page).toContain('Free editorial card');
    expect(page).not.toContain('main-street-featured-badge');
    expect(page).not.toContain('Featured local businesses');
  });
  it('preserves the paid feature and avoids duplicate editorial coverage when eligible', () => {
    const page = render([{ ...row, directory_spotlight_eligible: true }]);
    expect(page).toContain('Featured local businesses');
    expect(page).toContain('main-street-featured-badge');
    expect(page).not.toContain('Free editorial card');
  });
  it('preserves the existing empty state when there is no editorial spotlight', () => {
    expect(render([], false)).toContain('No featured placements are published here yet.');
  });
});
