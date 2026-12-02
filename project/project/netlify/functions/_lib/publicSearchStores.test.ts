import { describe, expect, it } from 'vitest';
import { loadPublicSearchStores } from './publicSearchStores';

describe('public store directory', () => {
  it('requires a live listing owned by the store for Discover', async () => {
    const tables: Record<string, object[]> = {
      storefronts: [
        { id: 'house', owner_id: 'seller', slug: 'house-jewelry' },
        { id: 'peer', owner_id: 'seller', slug: 'same-owner-picks' },
      ],
      store_settings: [
        { seller_id: 'member-profile', subdomain: 'member-shop' },
        { seller_id: 'empty', subdomain: 'empty-shop' },
        { seller_id: 'local-seller', subdomain: 'personal-listings' },
        { seller_id: 'promoter', subdomain: 'promoter-directory', layout_config: {
          business_directory: { enabled: true, category: 'Restaurant', city: 'Ottumwa', state: 'IA' },
        } },
        { seller_id: 'dual-profile', subdomain: 'dual-business', layout_config: {
          business_directory: { enabled: true, category: 'Bakery', city: 'Ottumwa', state: 'IA' },
        } },
        { seller_id: 'no-page', subdomain: null, store_name: 'Unlinked Bakery', layout_config: {
          business_directory: { enabled: true, category: 'Bakery', city: 'Ottumwa', state: 'IA' },
        } },
        { seller_id: 'restaurant', subdomain: 'local-lunch', layout_config: {
          business_directory: { enabled: true, category: 'Restaurant', city: 'Ottumwa', state: 'ia', phone: '(641) 555-0101' },
        } },
      ],
      affiliate_store_settings: [
        { affiliate_id: 'promoter', subdomain: 'promoter-shop' },
        { affiliate_id: 'member-auth', subdomain: 'duplicate-member-shop' },
      ],
      profiles: [
        { id: 'member-profile', user_id: 'member-auth' },
        { id: 'restaurant', role: 'seller' },
        { id: 'no-page', role: 'seller' },
        { id: 'promoter', user_id: 'promoter-auth', role: 'affiliate' },
        { id: 'dual-profile', user_id: 'dual-auth', role: 'affiliate' },
      ],
      products: [
        { id: 'jewelry', seller_id: 'seller', status: 'active', is_active: true, track_inventory: false },
        { id: 'shirt', seller_id: 'member-auth', status: 'active', is_active: true, track_inventory: false },
        { id: 'draft', seller_id: 'empty', status: 'draft', is_active: false },
        { id: 'mower', seller_id: 'local-seller', status: 'active', is_active: true, stock_quantity: 1, local_listing_standalone: true },
      ],
      storefront_products: [
        { storefront_id: 'house', product_id: 'jewelry', placement_source: 'manual' },
        { storefront_id: 'peer', product_id: 'jewelry', placement_source: 'affiliate' },
      ],
      seller_product_order: [{ seller_id: 'empty', product_id: 'jewelry' }],
      affiliate_products: [{ affiliate_id: 'promoter', product_id: 'jewelry', is_active: true }],
    };
    const db = {
      from: (table: string) => ({
        select: () => table === 'user_roles' ? {
          eq: () => ({ eq: () => ({ in: async () => ({ data: [{ user_id: 'dual-auth' }] }) }) }),
        } : { order: () => ({ range: async () => ({ data: tables[table] }) }) },
      }),
    };

    const discover = await loadPublicSearchStores(db, { ownListingsOnly: true });
    expect(discover.map(store => store.slug)).toEqual(['dual-business', 'house-jewelry', 'local-lunch', 'member-shop', '']);
    expect(discover.find(store => store.slug === 'local-lunch')).toMatchObject({
      directoryOnly: true, storePath: '/store/local-lunch', directory: { category: 'Restaurant', city: 'Ottumwa', state: 'IA', phone: '6415550101' },
    });

    expect(discover.some(store => store.slug === 'promoter-directory')).toBe(false);
    expect(discover.find(store => store.slug === 'dual-business')?.directory?.category).toBe('Bakery');

    const unlinked = discover.find(store => store.name === 'Unlinked Bakery');
    expect(unlinked?.listingId).toBe('directory:no-page');
    expect(unlinked).not.toHaveProperty('storePath');

    const sitemap = await loadPublicSearchStores(db);
    expect(sitemap.map(store => store.slug)).toContain('promoter-shop');
    expect(sitemap.map(store => store.slug)).not.toContain('personal-listings');
    expect(sitemap.some(store => store.name === 'Unlinked Bakery')).toBe(false);
  });
});
