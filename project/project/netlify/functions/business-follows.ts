import { readBusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import type { Handler, HandlerEvent } from '@netlify/functions';
import { getAuthedUser, requireAdmin } from './_lib/auth';
import { createSupabaseAdmin } from './_lib/supabase';
import { reply, unwrap, visitorKey, pushConfig, supportedPushEndpoint, decodePushKey, type FollowingDb } from './_lib/following';
import { handler as resolveStore } from './public-store-resolve';
import { isActivityId } from '../../shared/publicBusinessActivity';
import { businessCategories, communityCategories, communityLocation, defaultFollowingPreference, followingCategories, isFollowingSlug } from '../../shared/following';

const prefFields = 'disabled_categories,cadence,internal_enabled,push_enabled,time_zone,quiet_start,quiet_end';
const targetFields = 'disabled_categories,muted,followed_at';
const noticeKey = /^(activity:[1-9][0-9]{0,17}|(?:daily|weekly):[0-9]{4}-[0-9]{2}-[0-9]{2})$/;
const categoryList = (value: unknown, allowed: string[] = Object.keys(followingCategories)): value is string[] =>
  Array.isArray(value) && value.length <= allowed.length && value.every(key => allowed.includes(key)) && new Set(value).size === value.length;

async function businessBySlug(event: HandlerEvent, slug: string) {
  const result = await resolveStore({ ...event, queryStringParameters: { slug } }, {} as never, () => undefined);
  if (!result || result.statusCode === 404) return null;
  if (result.statusCode !== 200) throw new Error('Could not resolve the business');
  const store = JSON.parse(result.body || '{}');
  return isActivityId(store.store_id) ? { id: store.store_id as string, slug } : null;
}

async function track(db: FollowingDb, event: HandlerEvent, body: Record<string, unknown>) {
  const key = visitorKey(body.visitor);
  if (!key) return reply(400, { error: 'Invalid visit.' });
  if (body.event === 'visit') {
    await unwrap(db.from('following_visits').upsert({ visitor_key: key }, { ignoreDuplicates: true }));
    return reply(200, {});
  }
  const action = String(body.event);
  if (!['page', 'share', 'inquiry', 'website', 'listing', 'discovery'].includes(action)) return reply(400, { error: 'Invalid activity.' });
  let sellerId: string | null = null;
  let item = '';
  if (isFollowingSlug(body.store)) sellerId = (await businessBySlug(event, body.store))?.id || null;
  if ((action === 'listing' || action === 'discovery') && typeof body.item === 'string' && isActivityId(body.item) && typeof body.source === 'string' &&
    ['product', 'event', 'promotion', 'announcement'].includes(body.source)) {
    const [activity] = await unwrap(db.rpc('following_public_activity', { kind: body.source, item_id: body.item })) || [];
    if (activity?.path && Date.parse(activity.available_at) > Date.now()) return reply(404, {});
    if (activity?.path && Date.parse(activity.expires_at) < Date.now()) return reply(404, {});
    if (action === 'discovery') {
      if (!sellerId || !activity?.seller_id || sellerId === activity.seller_id) return reply(200, {});
      item = body.item + ':' + sellerId;
    } else item = body.item;
    sellerId = activity?.seller_id || null;
  }
  if (action === 'discovery' && !item) return reply(400, { error: 'Invalid discovery.' });
  if (sellerId) await unwrap(db.from('following_engagement').upsert({ seller_id: sellerId, event: action, visitor_key: key, item }, { ignoreDuplicates: true }));
  return reply(200, {});
}

async function preferences(db: FollowingDb, shopper: string) {
  const saved = await unwrap(db.from('following_preferences').select(prefFields).eq('shopper_id', shopper).maybeSingle());
  return saved || defaultFollowingPreference;
}

export const handler: Handler = async event => {
  try {
    const write = event.httpMethod === 'POST';
    if (!write && event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed.' });
    const params = event.queryStringParameters || {};
    const action = params.action || (params.store ? 'target' : 'overview');
    let body: Record<string, any> = {};
    if (write) {
      try {
        if ((event.body || '').length > 10000) throw new Error();
        body = JSON.parse(event.body || '{}');
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
      } catch {
        return reply(400, { error: 'Invalid request.' });
      }
    }
    const db = createSupabaseAdmin();
    if (action === 'track' && write) return await track(db, event, body);

    if (action === 'announcement' && !write) {
      if (!params.id || !isActivityId(params.id)) return reply(404, { error: 'Announcement unavailable.' });
      const row = await unwrap(db.from('following_announcements').select('id,title,body,page_slug,created_at,seller_id')
        .eq('id', params.id).eq('status', 'approved').maybeSingle());
      if (!row) return reply(404, { error: 'Announcement unavailable.' });
      const store = await unwrap(db.from('store_settings').select('store_name,layout_config')
        .eq('seller_id', row.seller_id).eq('subdomain', row.page_slug).maybeSingle());
      const location = readBusinessDirectoryListing(store?.layout_config?.business_directory);
      return reply(200, { announcement: {
        id: row.id, title: row.title, body: row.body, page_slug: row.page_slug,
        created_at: row.created_at, business_name: store?.store_name ?? null,
        city: location?.city ?? '', state: location?.state ?? '',
      } });
    }

    const header = event.headers.authorization || event.headers.Authorization;
    if (!header) return reply(401, { error: 'Sign in to manage your follows and notifications.' });
    const { user } = await getAuthedUser(header);
    if (!user) return reply(401, { error: 'Sign in to manage your follows and notifications.' });
    const shopper = user.id;

    if (action === 'target') {
      const place = communityLocation(params.city, params.state);
      let business: { id: string; slug: string | null } | null = null;
      if (isFollowingSlug(params.store)) business = await businessBySlug(event, params.store);
      if (!business && params.listing && isActivityId(params.listing)) {
        const kind = ['product', 'event', 'promotion'].includes(params.source || '') ? params.source : 'classified';
        const [listing] = await unwrap(db.rpc('following_public_activity', { kind, item_id: params.listing })) || [];
        if (listing?.seller_id && listing.path && (listing.expires_at === 'infinity' || Date.parse(listing.expires_at) > Date.now())) {
          business = { id: listing.seller_id, slug: null };
        }
      }
      if (!business && !place) return reply(404, { error: 'This page is unavailable to follow.' });
      if (write) {
        if (typeof body.following !== 'boolean') return reply(400, { error: 'Choose follow or unfollow.' });
        if (business?.id) await unwrap(db.rpc('following_set_business', { shopper, seller: business.id, slug: business.slug, follow: body.following }));
        else if (place) await unwrap(db.rpc('following_set_community', { shopper, community_city: place.city, community_state: place.state, follow: body.following }));
        return reply(200, { following: body.following });
      }
      const query = business?.id ? db.from('business_follows').select('active').eq('seller_id', business.id)
        : db.from('community_follows').select('active').eq('community_key', place!.key);
      const row = await unwrap(query.eq('shopper_id', shopper).maybeSingle());
      return reply(200, { following: Boolean(row?.active) });
    }

    if (action === 'overview' && !write) {
      const [businesses, communities, preference] = await Promise.all([
        unwrap(db.from('business_follows').select('seller_id,page_slug,' + targetFields).eq('shopper_id', shopper).eq('active', true).order('followed_at', { ascending: false })),
        unwrap(db.from('community_follows').select('community_key,city,state,' + targetFields).eq('shopper_id', shopper).eq('active', true).order('followed_at', { ascending: false })),
        preferences(db, shopper),
      ]);
      const ids = (businesses || []).map(row => row.seller_id);
      const profiles = ids.length ? await unwrap(db.from('profiles').select('id,subdomain').in('id', ids)) : [];
      const settings = ids.length ? await unwrap(db.from('store_settings').select('seller_id,store_name,subdomain').in('seller_id', ids)) : [];
      const profileMap = new Map((profiles || []).map(row => [row.id, row]));
      const settingsMap = new Map((settings || []).map(row => [row.seller_id, row]));
      return reply(200, {
        businesses: (businesses || []).map(row => {
          const profile = profileMap.get(row.seller_id);
          const setting = settingsMap.get(row.seller_id);
          return { ...row, slug: [row.page_slug, setting?.subdomain, profile?.subdomain].find(isFollowingSlug), name: setting?.store_name || row.page_slug || 'Beezio business' };
        }),
        communities: (communities || []).map(row => ({ ...row, name: row.city + ', ' + row.state })),
        preference,
        pushPublicKey: pushConfig()?.publicKey || null,
      });
    }

    if (action === 'feed' && !write) {
      const category = params.category && Object.hasOwn(followingCategories, params.category) ? params.category : null;
      return reply(200, { activity: await unwrap(db.rpc('following_feed', { shopper, category_filter: category, for_notice: params.summary === 'true' })) || [] });
    }

    if ((action === 'inbox' || action === 'badge') && !write) {
      const notices = await unwrap(db.rpc('following_notices', { shopper, for_push: false })) || [];
      return reply(200, {
        ...(action === 'inbox' ? { notices } : {}),
        unread: notices.filter((entry: { unread: boolean }) => entry.unread).length,
      });
    }

    if (action === 'read' && write) {
      if (body.all === true) {
        await unwrap(db.from('following_preferences').upsert({ shopper_id: shopper, read_before: new Date().toISOString() }));
      } else {
        if (typeof body.key !== 'string' || !noticeKey.test(body.key)) return reply(400, { error: 'Invalid notification.' });
        const notices = await unwrap(db.rpc('following_notices', { shopper, for_push: body.push === true })) || [];
        const notice = notices.find((row: any) => row.notice_key === body.key);
        if (!notice) return reply(404, { error: 'This notification is no longer available.' });
        await unwrap(db.from('following_reads').upsert(
          { shopper_id: shopper, notice_key: body.key, ...(body.open === true ? { opened_at: new Date().toISOString() } : {}) },
          { ignoreDuplicates: body.open !== true },
        ));
        const key = visitorKey(body.visitor);
        if (key && body.open === true) {
          const item = body.key;
          if (notice.seller_id) await unwrap(db.from('following_engagement').upsert({
            seller_id: notice.seller_id, item, event: 'notification', visitor_key: key,
          }, { ignoreDuplicates: true }));
          if (notice.seller_id && notice.community_key) await unwrap(db.from('following_engagement').upsert({
            seller_id: notice.seller_id, item: notice.community_key, event: 'notification_community', visitor_key: key,
          }, { ignoreDuplicates: true }));
        }
      }
      return reply(200, {});
    }

    if (action === 'target-preferences' && write) {
      const patch: Record<string, unknown> = {};
      const business = typeof body.seller_id === 'string' && isActivityId(body.seller_id);
      const community = typeof body.community_key === 'string' && /^[A-Z]{2}:.{1,80}$/.test(body.community_key);
      if (business === community) return reply(400, { error: 'Choose a business or community.' });
      if (typeof body.muted === 'boolean') patch.muted = body.muted;
      if (body.active === false) patch.active = false;
      if (categoryList(body.disabled_categories, business ? businessCategories : communityCategories)) patch.disabled_categories = body.disabled_categories;
      if (!Object.keys(patch).length) return reply(400, { error: 'Invalid notification preference.' });
      const query = business ? db.from('business_follows').update(patch).eq('seller_id', body.seller_id)
        : db.from('community_follows').update(patch).eq('community_key', body.community_key);
      await unwrap(query.eq('shopper_id', shopper).eq('active', true));
      return reply(200, {});
    }

    if (action === 'preferences' && write) {
      const previous = await preferences(db, shopper);
      const patch: Record<string, unknown> = { shopper_id: shopper };
      if (['instant','daily','weekly'].includes(body.cadence)) {
        patch.cadence = body.cadence;
        if (previous.cadence !== body.cadence) patch.cadence_since = new Date().toISOString();
      }
      if (categoryList(body.disabled_categories)) patch.disabled_categories = body.disabled_categories;
      if (typeof body.internal_enabled === 'boolean') patch.internal_enabled = body.internal_enabled;
      if (body.push_enabled === false) await unwrap(db.rpc('following_disable_push', { shopper }));
      if (typeof body.time_zone === 'string' && /^[A-Za-z0-9_+/-]{1,64}$/.test(body.time_zone)) {
        try {
          const normalized = new Intl.DateTimeFormat('en-US', { timeZone: body.time_zone }).resolvedOptions().timeZone;
          patch.time_zone = normalized;
        } catch { return reply(400, { error: 'Choose a valid time zone.' }); }
      }
      const clock = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
      if (body.quiet_start === null && body.quiet_end === null) {
        patch.quiet_start = null;
        patch.quiet_end = null;
      } else if ('quiet_start' in body || 'quiet_end' in body) {
        if (typeof body.quiet_start !== 'string' || typeof body.quiet_end !== 'string' ||
          !clock.test(body.quiet_start) || !clock.test(body.quiet_end) || body.quiet_start === body.quiet_end) {
          return reply(400, { error: 'Enter two distinct quiet-hour times.' });
        }
        patch.quiet_start = body.quiet_start;
        patch.quiet_end = body.quiet_end;
      }
      const preference = await unwrap(db.from('following_preferences').upsert(patch).select(prefFields).single());
      return reply(200, { preference });
    }

    if (action === 'push' && write) {
      if (!supportedPushEndpoint(body.endpoint)) return reply(400, { error: 'This browser push service is unsupported.' });
      if (body.remove === true) {
        await unwrap(db.from('following_push_subscriptions').update({ active: false }).eq('shopper_id', shopper).eq('endpoint', body.endpoint));
        return reply(200, {});
      }
      if (!pushConfig()) return reply(503, { error: 'Browser push is unavailable.' });
      if (!decodePushKey(body.p256dh, 65) || !decodePushKey(body.auth, 16)) return reply(400, { error: 'Invalid browser subscription.' });
      const registered = await unwrap(db.rpc('following_register_push', { shopper, url: body.endpoint, key: body.p256dh, secret: body.auth }));
      return registered ? reply(200, {}) : reply(409, { error: 'Couldn’t register this browser subscription.' });
    }

    if (action === 'business-analytics' && !write) {
      const owner = await unwrap(db.rpc('following_profile', { owner: shopper }));
      if (!owner) return reply(404, { error: 'Business profile unavailable.' });
      const [stats, classified, announcements] = await Promise.all([
        unwrap(db.rpc('following_analytics', { owner_id: owner })),
        unwrap(db.from('classified_listings').select('id').eq('owner_id', shopper)),
        unwrap(db.from('following_announcements').select('id,title,status,created_at').eq('seller_id', owner).order('created_at', { ascending: false }).limit(30)),
      ]);
      const listingIds = (classified || []).map(row => row.id);
      const listing = listingIds.length ? await unwrap(db.from('classified_engagement').select('event,total')
        .in('listing_id', listingIds).gte('day', new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10))) : [];
      for (const row of listing || []) {
        const key = ({ view: 'listing', contact: 'inquiry', external: 'website', share: 'share', test_drive: 'inquiry' } as Record<string, string>)[row.event];
        if (key) stats.engagement[key] = (stats.engagement[key] || 0) + row.total;
      }
      return reply(200, { stats, announcements });
    }

    if (action === 'announcement' && write) {
      const business = isFollowingSlug(body.store) ? await businessBySlug(event, body.store) : null;
      const owner = await unwrap(db.rpc('following_profile', { owner: shopper }));
      if (!owner || business?.id !== owner) return reply(403, { error: 'Enter the page for a business you own.' });
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const text = typeof body.body === 'string' ? body.body.trim() : '';
      if (!title || title.length > 150 || !text || text.length > 2000) return reply(400, { error: 'Enter a title and announcement.' });
      const id = await unwrap(db.rpc('following_submit_announcement', { owner_id: owner, slug: business.slug, title_text: title, body_text: text }));
      return id ? reply(200, {}) : reply(429, { error: 'You can submit one announcement per day.' });
    }

    if (action === 'admin') {
      await requireAdmin(event);
      if (write) {
        if (typeof body.id !== 'string' || !isActivityId(body.id) || !['approved','removed'].includes(body.status)) return reply(400, { error: 'Invalid decision.' });
        await unwrap(db.from('following_announcements').update({ status: body.status }).eq('id', body.id).neq('status','removed'));
        return reply(200, {});
      }
      const [stats, announcements] = await Promise.all([
        unwrap(db.rpc('following_admin_stats', { search: String(params.search || '').replace(/[%_]/g, '').slice(0, 84), page_offset: Math.min(100000, Math.max(0, Number.parseInt(params.offset || '0', 10) || 0)) })),
        unwrap(db.from('following_announcements').select('id,title,body,page_slug,status').in('status', ['review','approved']).order('created_at', { ascending: false }).limit(50)),
      ]);
      return reply(200, { stats, announcements });
    }

    return reply(404, { error: 'Notification action not found.' });
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode || 503;
    return reply(status, { error: status === 403 ? 'This action requires business or administrator access.' : 'Beezio notifications are temporarily unavailable. Try again.' });
  }
};
