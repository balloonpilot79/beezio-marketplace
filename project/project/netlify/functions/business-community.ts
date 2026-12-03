import type { Handler } from '@netlify/functions';
import { readBusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import { communityLocation, isFollowingSlug } from '../../shared/following';
import { isActivityId } from '../../shared/publicBusinessActivity';
import { assertEmailVerified, requireSellerOrAdmin } from './_lib/auth';
import { reply, unwrap } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';

export const handler: Handler = async event => {
  const action = event.queryStringParameters?.action || 'page';
  try {
    if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed.' });
    const db = createSupabaseAdmin();
    if (action === 'updates' && event.httpMethod === 'GET') {
      const area = communityLocation(event.queryStringParameters?.city, event.queryStringParameters?.state);
      if (!area) return reply(400, { error: 'Choose a city and state.' });
      const updates = await unwrap(db.rpc('community_recent_updates', { city_name: area.city, state_code: area.state }));
      return reply(200, { updates });
    }

    const { userId } = await requireSellerOrAdmin(event);
    if (event.httpMethod === 'POST') {
      const { data, error } = await db.auth.admin.getUserById(userId);
      if (error || !data.user) return reply(401, { error: 'Sign in again to publish.' });
      assertEmailVerified(data.user);
    }
    const owner = await unwrap(db.rpc('following_profile', { owner: userId }));
    if (!owner) return reply(404, { error: 'Your business account is still being set up.' });

    if (action === 'page' && event.httpMethod === 'GET') {
      const [store, updates] = await Promise.all([
        unwrap(db.from('store_settings').select('subdomain,store_name,layout_config').eq('seller_id', owner).maybeSingle()),
        unwrap(db.from('following_announcements').select('id,title,status').eq('seller_id', owner)
          .order('created_at', { ascending: false }).limit(10)),
      ]);
      return reply(200, {
        slug: store?.subdomain ?? null,
        name: store?.store_name ?? '',
        directory: readBusinessDirectoryListing(store?.layout_config?.business_directory),
        updates: updates || [],
      });
    }

    if (event.httpMethod !== 'POST') return reply(404, { error: 'Unknown action.' });
    let body: Record<string, unknown>;
    try {
      if ((event.body || '').length > 10000) throw new Error();
      body = JSON.parse(event.body || '{}');
      if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error();
    } catch {
      return reply(400, { error: 'Invalid request.' });
    }

    if (action === 'page') {
      const place = communityLocation(body.city, body.state);
      const directory = place && readBusinessDirectoryListing({ ...body, ...place, enabled: true });
      if (!directory || !/^[0-9]{5}$/.test(String(body.zip || '').trim())) {
        return reply(400, { error: 'Enter a category, city, state and five-digit ZIP. Check the public phone number if provided.' });
      }
      if (String(body.website || '').trim() && !directory.website) {
        return reply(400, { error: 'Enter a public HTTPS website or booking link.' });
      }
      const changed = await unwrap(db.rpc('publish_community_business', { owner_id: owner, directory: {
        enabled: true, category: directory.category, city: directory.city, state: directory.state,
        zip: directory.zip, phone: directory.phone,
        ...Object.fromEntries((['hours', 'publicAddress', 'serviceZips', 'website'] as const)
          .filter(key => Object.hasOwn(body, key)).map(key => [key, directory[key] || ''])),
      } }));
      return changed ? reply(200, { slug: changed }) : reply(409, { error: 'Your business needs a page name before it can publish.' });
    }

    if (action === 'publish') {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const text = typeof body.body === 'string' ? body.body.trim() : '';
      if (!title || title.length > 150 || !text || text.length > 2000) {
        return reply(400, { error: 'Enter a title and an update of up to 2,000 characters.' });
      }
      const store = await unwrap(db.from('store_settings').select('subdomain,layout_config').eq('seller_id', owner).maybeSingle());
      if (!isFollowingSlug(store?.subdomain) || !readBusinessDirectoryListing(store?.layout_config?.business_directory)) {
        return reply(409, { error: 'Publish your business page first.' });
      }
      const id = await unwrap(db.rpc('publish_community_update', {
        owner_id: owner, slug: store.subdomain, title_text: title, body_text: text,
      }));
      return id ? reply(201, { id }) : reply(429, { error: 'You can post one business update per day.' });
    }

    if (action === 'remove' && typeof body.id === 'string' && isActivityId(body.id)) {
      const removed = await unwrap(db.from('following_announcements').update({ status: 'removed' })
        .eq('seller_id', owner).eq('id', body.id).select('id').maybeSingle());
      return removed ? reply(200, {}) : reply(404, { error: 'Update unavailable.' });
    }
    return reply(404, { error: 'Unknown action.' });
  } catch (error: any) {
    const status = error?.statusCode || 500;
    return reply(status, { error: status < 500 ? error.message : 'Could not load or publish this business update. Try again.' });
  }
};
