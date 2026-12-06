import type { Handler } from '@netlify/functions';
import { createSupabaseAdmin } from './_lib/supabase';
import { readBusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import { isActivityId } from '../../shared/publicBusinessActivity';
import { isPublicStoreProduct } from '../../shared/publicProductVisibility';
import { publicWebUrl } from '../../shared/publicWebUrl';
import { normalizeUsState } from '../../src/utils/locationMatching';

type PublicBusiness = {
  owner_user_id: string; business_type: string; business_name: string; town: string; state: string; phone: string;
};
const fields = 'owner_user_id,business_type,business_name,town,state,phone';
const response = (statusCode: number, data: unknown) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': statusCode === 200 ? 'public, max-age=20, s-maxage=30' : 'no-store' },
  body: JSON.stringify(data),
});
const labelByProduct: Record<string, string> = {
  daily_boost: 'Daily Boost', weekend_boost: 'Weekend Boost',
  weekly_boost: 'Weekly Boost', monthly_boost: 'Monthly Spotlight', daily_deal_7d: 'Daily Deal',
};
const basic = (b: PublicBusiness) => ({
  id: b.owner_user_id, businessType: b.business_type, name: b.business_name,
  town: b.town, state: b.state, phone: b.phone,
});

export const handler: Handler = async ({ httpMethod, queryStringParameters: query }) => {
  if (httpMethod !== 'GET') return response(405, { error: 'Use GET.' });
  if (process.env.BEEZIO_B2B_DEPLOY_ENABLED !== 'true') return response(404, { error: 'Business listings are unavailable.' });
  try {
    const db = createSupabaseAdmin();
    if (query?.id) {
      if (!isActivityId(query.id)) return response(404, { error: 'Business not found.' });
      const b = await db.from('b2b_businesses').select(fields).eq('owner_user_id', query.id).maybeSingle();
      if (b.error) throw b.error;
      if (!b.data) return response(404, { error: 'Business not found.' });
      const business = basic(b.data as PublicBusiness);
      const [e, p, v, extras] = await Promise.all([
        db.from('business_entitlements').select('plan_slug').eq('owner_user_id', business.id).eq('status','active')
          .gt('period_end', new Date().toISOString()).maybeSingle(),
        db.rpc('following_profile', { owner: business.id }),
        db.from('classified_verifications').select('kind').eq('owner_id', business.id).eq('status','verified').limit(2),
        db.from('b2b_business_profiles').select('address,trade,website,booking_url,photos,roster').eq('owner_user_id',business.id).maybeSingle(),
      ]);
      if (e.error || p.error || v.error || extras.error) throw new Error('Could not check public profile eligibility');
      const linkAndGallery = ['verified_pro', 'category_sponsor'].includes(e.data?.plan_slug ?? '');
      const isAgent = ['re_agent','re_brokerage'].includes(e.data?.plan_slug ?? '') &&
        (v.data || []).some(item => item.kind === 'property');
      const ownedStore = p.data ? await db.from('store_settings').select('subdomain,layout_config,store_banner')
        .eq('seller_id', p.data).maybeSingle() : null;
      if (ownedStore?.error) throw ownedStore.error;
      const directory = readBusinessDirectoryListing(ownedStore?.data?.layout_config?.business_directory);
      const storeSlug = ownedStore?.data?.subdomain;
      return response(200, {
        business: { ...business, category: extras.data?.trade || directory?.category || '', address: extras.data?.address || directory?.publicAddress || '',
          verifiedAgent: isAgent, quote: linkAndGallery,
          website: linkAndGallery ? publicWebUrl(extras.data?.website) || directory?.website || '' : '',
          booking: linkAndGallery ? publicWebUrl(extras.data?.booking_url) || '' : '',
          photos: linkAndGallery ? (extras.data?.photos?.length ? extras.data.photos : [ownedStore?.data?.store_banner])
            .map(publicWebUrl).filter(Boolean) : [],
          roster: e.data?.plan_slug === 're_brokerage' && Array.isArray(extras.data?.roster) ? extras.data.roster : [],
          storePath: typeof storeSlug === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(storeSlug) ? '/store/' + storeSlug : '',
        },
      });
    }

    const city = query?.city?.trim();
    const state = normalizeUsState(query?.state);
    if (!city || city.length > 80 || /[%_\\\x00-\x1f]/.test(city) || !state)
      return response(400, { error: 'Choose a city and state.' });
    const now = new Date().toISOString();
    const [placements, businesses, extraTowns, pins] = await Promise.all([
      db.from('b2b_placements').select('id,owner_user_id,product_slug,target,starts_at,ends_at,source_payment_id,source_checkout_id')
        .eq('state',state).ilike('town',city).eq('status','scheduled').lte('starts_at',now).gt('ends_at',now)
        .order('starts_at',{ascending:false}).limit(30),
      db.from('b2b_businesses').select(fields).eq('state',state).ilike('town',city).order('business_name').limit(50),
      db.rpc('b2b_public_additional_town_retailers',{p_town:city,p_state:state}),
      db.from('b2b_checkouts').select('id,owner_user_id,product_slug,pin_scope').eq('state',state).ilike('town',city)
        .eq('status','active').not('pin_scope','is',null).limit(80),
    ]);
    if (placements.error || businesses.error || extraTowns.error || pins.error) throw new Error('Could not read business placements');
    const found = new Map([...(businesses.data || []), ...(extraTowns.data || [])].map(b => [b.owner_user_id, b as PublicBusiness]));
    const ids = [...new Set([...(placements.data || []).map(p => p.owner_user_id), ...(pins.data || []).map(p => p.owner_user_id)])].filter(id => !found.has(id));
    if (ids.length) {
      const extra = await db.from('b2b_businesses').select(fields).in('owner_user_id',ids).eq('state',state).ilike('town',city);
      if (extra.error) throw extra.error;
      for (const row of extra.data || []) found.set(row.owner_user_id, row as PublicBusiness);
    }
    const includedIds = [...new Set((placements.data || []).filter(p => !p.source_payment_id).map(p => p.owner_user_id))];
    const activeEntitlements = new Map<string, string>();
    if (includedIds.length) {
      const active = await db.from('business_entitlements').select('owner_user_id,checkout_id')
        .in('owner_user_id',includedIds).eq('status','active').gt('period_end',now);
      if (active.error) throw active.error;
      for (const e of active.data || []) activeEntitlements.set(e.owner_user_id,e.checkout_id);
    }
    const cards = await Promise.all((placements.data || []).map(async p => {
      const merchant = found.get(p.owner_user_id);
      if (!merchant || !labelByProduct[p.product_slug]) return null;
      if (!p.source_payment_id && (!p.source_checkout_id || activeEntitlements.get(p.owner_user_id) !== p.source_checkout_id)) return null;
      let title = merchant.business_name;
      let href = '/local-business/' + merchant.owner_user_id;
      let image = '';
      if (p.target) {
        if (!isActivityId(p.target)) return null;
        const allowed = await db.rpc('b2b_target_allowed', {
          p_owner: merchant.owner_user_id, p_business_type: merchant.business_type, p_town: merchant.town,
          p_state: merchant.state, p_target: p.target,
        });
        if (allowed.error || !allowed.data) return null;
        if (merchant.business_type === 'real_estate' || merchant.business_type === 'auto') {
          const detail = await db.rpc('classified_detail', { listing_id: p.target });
          const row = detail.data?.[0];
          if (detail.error || !row || row.owner_id !== merchant.owner_user_id || row.availability !== 'available') return null;
          title = row.title; image = publicWebUrl(row.photos?.[0]) ?? '';
          href = (merchant.business_type === 'real_estate' ? '/real-estate/' : '/vehicles/') + p.target;
        } else {
          const item = await db.from('products').select('id,title,images,is_digital,is_active,status,in_stock,track_inventory,stock_quantity,total_inventory')
            .eq('id',p.target).maybeSingle();
          if (item.error || !isPublicStoreProduct(item.data)) return null;
          title = item.data.title; image = publicWebUrl(item.data.images?.[0]) ?? ''; href = '/product/' + p.target;
        }
      }
      return { id: p.id, title, href, image, label: labelByProduct[p.product_slug], product: p.product_slug, expiresAt: p.ends_at, business: merchant.business_name };
    }));
    const ownerIds = [...found.keys()];
    const [eligible, labels] = ownerIds.length ? await Promise.all([
      db.from('business_entitlements').select('owner_user_id,checkout_id,plan_slug').in('owner_user_id',ownerIds)
        .eq('status','active').gt('period_end',now),
      db.from('b2b_business_profiles').select('owner_user_id,trade').in('owner_user_id',ownerIds),
    ]) : [{ data: [], error: null }, { data: [], error: null }];
    if (eligible.error || labels.error) throw new Error('Could not verify business placements');
    const plans = new Map((eligible.data || []).map(e => [e.owner_user_id,e]));
    const trades = new Map((labels.data || []).map(e => [e.owner_user_id,e.trade]));
    const locked = new Set((pins.data || []).filter(p => plans.get(p.owner_user_id)?.checkout_id === p.id).map(p => p.owner_user_id));
    const shops = [...found.values()].map(b => {
      const plan = plans.get(b.owner_user_id)?.plan_slug;
      const pinned = locked.has(b.owner_user_id);
      const badge = pinned && plan === 'category_sponsor' ? 'Recommended Local Pro'
        : pinned && plan === 'auto_franchise' ? 'Featured Automotive Dealer'
        : plan === 'pro_retailer' ? 'Featured Local Retailer' : '';
      return { ...basic(b), category: trades.get(b.owner_user_id) || '', badge, priority: pinned ? 2 : badge ? 1 : 0 };
    }).sort((a,b) => b.priority-a.priority || a.name.localeCompare(b.name));
    return response(200, { businesses: shops.slice(0,50), placements: cards.filter(Boolean).slice(0,12) });
  } catch {
    return response(503, { error: 'Business listings are temporarily unavailable.' });
  }
};
