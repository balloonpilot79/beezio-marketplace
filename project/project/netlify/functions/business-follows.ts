import type { Handler } from '@netlify/functions';
import { requireAuthenticatedProfile } from './_lib/auth';
import { createSupabaseAdmin } from './_lib/supabase';
import { readBusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import { isPublicMarketplaceProduct } from '../../shared/publicProductVisibility';

const json = (statusCode: number, body: unknown) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  body: JSON.stringify(body),
});

export const handler: Handler = async event => {
  try {
    if (!['GET', 'POST'].includes(event.httpMethod)) return json(405, { error: 'Method not allowed.' });
    const { userId } = await requireAuthenticatedProfile(event);
    const db = createSupabaseAdmin();
    const slug = String(event.queryStringParameters?.store || '').trim().toLowerCase();

    if (slug || event.httpMethod === 'POST') {
      if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) return json(400, { error: 'Choose a Beezio business.' });
      const store = await db.from('store_settings').select('seller_id,layout_config').eq('subdomain', slug).maybeSingle();
      if (store.error) throw new Error('Could not look up this business.');
      if (!store.data || !readBusinessDirectoryListing(store.data.layout_config?.business_directory)) {
        return json(404, { error: 'This business is unavailable to follow.' });
      }
      const seller = await db.from('profiles').select('id,user_id,role,primary_role').eq('id', store.data.seller_id).maybeSingle();
      if (seller.error) throw new Error('Could not verify this business.');
      if (!seller.data) return json(404, { error: 'This business is unavailable to follow.' });
      const sellerId = seller.data.id;
      const existing = db.from('business_follows').select('seller_id').eq('shopper_id', userId).eq('seller_id', sellerId);
      if (event.httpMethod === 'GET') {
        const { data, error } = await existing.maybeSingle();
        if (error) throw new Error('Could not load follow status.');
        return json(200, { following: Boolean(data) });
      }
      let body;
      try { body = JSON.parse(event.body || ''); } catch { return json(400, { error: 'Invalid request.' }); }
      if (typeof body?.following !== 'boolean') return json(400, { error: 'Choose follow or unfollow.' });
      if (body.following) {
        if (![seller.data.role, seller.data.primary_role].some(role => ['seller', 'admin', 'business'].includes(role))) {
          const role = await db.from('user_roles').select('user_id')
            .eq('user_id', seller.data.user_id || sellerId).eq('is_active', true).eq('role', 'seller').limit(1);
          if (role.error) throw new Error('Could not verify this business.');
          if (!role.data?.length) return json(404, { error: 'This business is unavailable to follow.' });
        }
        const result = await db.from('business_follows').upsert({ shopper_id: userId, seller_id: sellerId }, { ignoreDuplicates: true });
        if (result.error) throw new Error('Could not follow this business.');
      } else {
        const result = await db.from('business_follows').delete().eq('shopper_id', userId).eq('seller_id', sellerId);
        if (result.error) throw new Error('Could not unfollow this business.');
      }
      return json(200, { following: body.following });
    }

    const follows = await db.from('business_follows').select('seller_id,followed_at').eq('shopper_id', userId)
      .order('followed_at', { ascending: false }).limit(150);
    if (follows.error) throw new Error('Could not load followed businesses.');
    const ids = (follows.data || []).map(row => row.seller_id);
    if (!ids.length) return json(200, { businesses: [], updates: [] });
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const [stores, products] = await Promise.all([
      db.from('store_settings').select('seller_id,subdomain,store_name,layout_config').in('seller_id', ids),
      db.from('products').select('id,title,seller_id,created_at,is_active,is_promotable,affiliate_enabled,direct_marketplace_listing,status,inventory_source,in_stock,stock_quantity,total_inventory,track_inventory')
        .in('seller_id', ids).eq('status', 'active').eq('is_active', true).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(100),
    ]);
    if (stores.error || products.error) throw new Error('Could not load business updates.');
    const bySeller = new Map((stores.data || []).map(store => [store.seller_id, {
      slug: store.subdomain,
      name: store.store_name,
      listed: Boolean(readBusinessDirectoryListing(store.layout_config?.business_directory)),
    }]));
    const followsSince = new Map((follows.data || []).map(row => [row.seller_id, row.followed_at]));
    const businesses = ids.flatMap(id => {
      const store = bySeller.get(id);
      return store?.listed && store.slug ? [{ slug: store.slug, name: store.name }] : [];
    });
    const updates = (products.data || []).flatMap(product => {
      const store = bySeller.get(product.seller_id);
      if (!store?.listed || !isPublicMarketplaceProduct(product) || product.created_at < (followsSince.get(product.seller_id) || since)) return [];
      return [{ id: product.id, title: product.title, created_at: product.created_at, business: store.name }];
    }).slice(0, 25);
    return json(200, { businesses, updates });
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode || 500;
    return json(status, { error: status === 401 ? 'Sign in to follow a business.' : 'Could not load business follows.' });
  }
};
