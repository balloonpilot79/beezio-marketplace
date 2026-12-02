-- Reuse existing business follows, including rows created before notification preferences existed.
alter table public.business_follows
  add column disabled_categories text[] not null default '{}',
  add column active boolean not null default true,
  add column muted boolean not null default false,
  add column page_slug text;
grant update(disabled_categories, muted, page_slug, active, followed_at) on public.business_follows to service_role;
create index business_follows_audience on public.business_follows(seller_id, shopper_id);

create table public.community_follows (
  shopper_id uuid not null references auth.users(id) on delete cascade,
  community_key text not null check (length(community_key) between 4 and 84),
  city text not null check (length(city) between 1 and 80),
  state text not null check (state ~ '^[A-Z]{2}$'),
  followed_at timestamptz not null default now(),
  disabled_categories text[] not null default '{}',
  muted boolean not null default false,
  active boolean not null default true,
  primary key (shopper_id, community_key)
);
create index community_follows_audience on public.community_follows(community_key, shopper_id);

create table public.following_preferences (
  shopper_id uuid primary key references auth.users(id) on delete cascade,
  disabled_categories text[] not null default '{}',
  cadence text not null default 'instant' check (cadence in ('instant', 'daily', 'weekly')),
  internal_enabled boolean not null default true,
  push_enabled boolean not null default false,
  time_zone text not null default 'America/Chicago',
  quiet_start time,
  quiet_end time,
  read_before timestamptz,
  cadence_since timestamptz,
  check ((quiet_start is null) = (quiet_end is null)),
  check (quiet_start is null or quiet_start <> quiet_end)
);
create table public.following_reads (
  shopper_id uuid not null references auth.users(id) on delete cascade,
  notice_key text not null check (length(notice_key) <= 100),
  read_at timestamptz not null default now(),
  opened_at timestamptz,
  primary key (shopper_id, notice_key)
);
create table public.following_announcements (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  page_slug text not null check (page_slug ~ '^[a-z0-9][a-z0-9-]{0,99}$'),
  title text not null check (length(btrim(title)) between 1 and 150),
  body text not null check (length(btrim(body)) between 1 and 2000),
  status text not null default 'review' check (status in ('review','approved','removed')),
  created_at timestamptz not null default now()
);
create index following_announcements_owner on public.following_announcements(seller_id, created_at desc);

-- Only source pointers, routing keys and publication timestamps are retained here.
create table public.following_activity (
  id bigint generated always as identity primary key,
  source text not null,
  source_id uuid not null,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  community_key text,
  published_at timestamptz not null,
  unique (source, source_id)
);
create index following_activity_business on public.following_activity(seller_id, published_at desc);
create index following_activity_community on public.following_activity(community_key, published_at desc) where community_key is not null;
create index following_activity_retention on public.following_activity(published_at);

create table public.following_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shopper_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 1024),
  p256dh text not null,
  auth_secret text not null,
  active boolean not null default true,
  subscribed_at timestamptz not null default now(),
  last_checked_at timestamptz not null default 'epoch'
);
create index following_push_owner on public.following_push_subscriptions(shopper_id);
create index following_push_poll on public.following_push_subscriptions(last_checked_at, id);
create table public.following_push_deliveries (
  subscription_id uuid not null references public.following_push_subscriptions(id) on delete cascade,
  notice_key text not null,
  status text not null default 'claimed' check (status in ('claimed','sent','failed')),
  created_at timestamptz not null default now(),
  primary key (subscription_id, notice_key)
);
create index following_push_delivery_time on public.following_push_deliveries(created_at);
create index following_push_subscription_time on public.following_push_deliveries(subscription_id, created_at desc);

-- Returning visitor measurements use a server-keyed, per-site identifier and calendar day.
create table public.following_visits (
  visitor_key text not null,
  visited_on date not null default current_date,
  primary key (visitor_key, visited_on)
);
create table public.following_engagement (
  seller_id uuid not null references public.profiles(id) on delete cascade,
  visited_on date not null default current_date,
  event text not null,
  visitor_key text not null,
  item text not null default '',
  primary key (seller_id, visited_on, event, visitor_key, item)
);
create index following_engagement_day on public.following_engagement(visited_on);
create index following_visits_day on public.following_visits(visited_on);

alter table public.community_follows enable row level security;
alter table public.following_preferences enable row level security;
alter table public.following_reads enable row level security;
alter table public.following_announcements enable row level security;
alter table public.following_activity enable row level security;
alter table public.following_push_subscriptions enable row level security;
alter table public.following_push_deliveries enable row level security;
alter table public.following_visits enable row level security;
alter table public.following_engagement enable row level security;
revoke all on public.community_follows, public.following_preferences, public.following_reads,
  public.following_announcements, public.following_activity, public.following_push_subscriptions,
  public.following_push_deliveries, public.following_visits, public.following_engagement from public, anon, authenticated;
grant select, insert, update, delete on public.community_follows, public.following_preferences, public.following_reads,
  public.following_announcements, public.following_push_subscriptions, public.following_push_deliveries,
  public.following_visits, public.following_engagement to service_role;
grant select, delete on public.following_activity to service_role;

create function public.following_community(city text, state text) returns text
language sql immutable strict set search_path = '' as $$
  select upper(btrim(state)) || ':' || lower(regexp_replace(btrim(city), '[[:space:]]+', ' ', 'g'))
  where btrim(city) <> '' and upper(btrim(state)) ~ '^[A-Z]{2}$'
$$;

create function public.following_profile(owner uuid) returns uuid
language sql stable set search_path = '' as $$
  select id from public.profiles where id = owner or user_id = owner order by (id = owner) desc limit 1
$$;

create function public.following_timestamp(value text) returns timestamptz
language sql stable strict set search_path = '' as $$
  select case when value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' and pg_input_is_valid(value,'timestamp with time zone')
    then value::timestamptz end
$$;

create function public.following_directory_valid(info jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(info->'enabled' = 'true'::jsonb and btrim(info->>'category') <> ''
    and public.following_community(left(btrim(info->>'city'),80), left(btrim(info->>'state'),2)) is not null
    and regexp_replace(coalesce(info->>'phone',''), '[^0-9]', '', 'g') ~ '^(1?[0-9]{10})?$', false)
$$;

-- Keep moderation and visibility tied to the existing publication sources.
create function public.following_public_activity(kind text, item_id uuid)
returns table(seller_id uuid, community_key text, category text, title text, path text, available_at timestamptz, expires_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if kind in ('product','placement','affiliate') then
    return query
      select owner.profile_id,
        case when p.status <> 'store_only' and kind = 'product' and
          ((p.affiliate_enabled is not false and p.is_promotable is not false) or (p.direct_marketplace_listing and p.affiliate_enabled is false))
          then public.following_community(coalesce(nullif(p.local_listing_city,''), d.info->>'city'), coalesce(nullif(p.pickup_state,''), d.info->>'state')) end,
        case when p.service_details is not null then 'services' when p.restaurant_special then 'specials' else 'products' end,
        p.title::text, case when s.slug is not null then '/store/' || s.slug || '/product/' || p.id
          when kind = 'affiliate' then '/store/' || ast.subdomain || '/product/' || p.id
          when p.status = 'store_only' then '/store/' || legacy.subdomain || '/product/' || p.id
          else '/product/' || p.id end,
        '-infinity'::timestamptz,
        case when p.restaurant_special then public.following_timestamp(p.restaurant_window->>'endsAt') else 'infinity'::timestamptz end
      from public.products p
      left join public.storefront_products sp on kind = 'placement' and sp.id = item_id and sp.product_id = p.id
      left join public.storefronts s on s.id = sp.storefront_id and s.is_active
      left join public.affiliate_products ap on kind = 'affiliate' and ap.id = item_id and ap.product_id = p.id and ap.is_active is not false
      left join lateral (select a.subdomain from public.affiliate_store_settings a where a.affiliate_id = ap.affiliate_id
        and a.is_active is not false and a.subdomain ~ '^[a-z0-9][a-z0-9-]{0,99}$' limit 1) ast on true
      cross join lateral (select public.following_profile(coalesce(s.owner_id,ap.affiliate_id,p.seller_id)) profile_id) owner
      left join lateral (select ss.subdomain, ss.layout_config from public.store_settings ss where ss.seller_id = owner.profile_id
        order by public.following_directory_valid(ss.layout_config->'business_directory') desc, ss.updated_at desc nulls last limit 1) legacy on true
      left join lateral (select legacy.layout_config->'business_directory' info where public.following_directory_valid(legacy.layout_config->'business_directory')) d on true
      where p.id = case kind when 'product' then item_id
        when 'placement' then (select x.product_id from public.storefront_products x where x.id = item_id)
        else (select x.product_id from public.affiliate_products x where x.id = item_id) end
        and p.id <> '721f1a14-645b-4aee-97b2-ec9ae780eeca'
        and p.is_active is not false and coalesce(nullif(p.status,''),'active') in ('active','store_only')
        and p.in_stock is not false and (p.track_inventory is false or coalesce(p.stock_quantity,p.total_inventory,1) > 0)
        and (kind <> 'placement' or (s.id is not null and (p.seller_id = s.owner_id or
          (p.status <> 'store_only' and p.affiliate_enabled is not false and p.is_promotable is not false))))
        and (kind <> 'affiliate' or (ast.subdomain is not null and p.status <> 'store_only' and p.affiliate_enabled is not false and p.is_promotable is not false))
        and (p.status <> 'store_only' or s.slug is not null or legacy.subdomain ~ '^[a-z0-9][a-z0-9-]{0,99}$')
        and (p.service_details is null or exists (select 1 from public.service_offer_approvals a where a.product_id = p.id and a.active and a.approved_details = p.service_details))
        and (p.restaurant_special is not true or (public.following_timestamp(p.restaurant_window->>'endsAt') is not null and public.restaurant_offers_approved(array[p.id])));
  elsif kind = 'event' then
    return query select public.following_profile(e.owner_user_id), public.following_community(e.city,e.state),
      'events'::text, e.title, '/events/' || e.id, '-infinity'::timestamptz, e.ends_at
    from public.business_events e where e.id = item_id and e.status = 'published'
      and (e.classified_listing_id is null or public.classified_event_visible(e.classified_listing_id,e.owner_user_id));
  elsif kind = 'promotion' then
    return query select public.following_profile(p.owner_user_id), public.following_community(p.city,p.state),
      case when p.placement = 'daily_deal' then 'deals' else 'promotions' end, p.title,
      case when p.placement = 'daily_deal' then '/deals/' || p.id else '/deals/' || p.id end, p.starts_at, p.ends_at
    from public.business_promotions p where p.id = item_id and not p.cancelled;
  elsif kind = 'classified' then
    return query select public.following_profile(l.owner_id), public.following_community(l.city,l.state),
      case when l.kind = 'vehicle' then 'vehicles' else 'property' end, l.title,
      case when l.kind = 'vehicle' then '/vehicles/' || l.id else '/real-estate/' || l.id end, '-infinity'::timestamptz, l.expires_at
    from public.classified_listings l where l.id = item_id and l.availability = 'available' and public.classified_public(l);
  elsif kind = 'directory' then
    return query select s.seller_id, public.following_community(left(btrim(d.info->>'city'),80), left(btrim(d.info->>'state'),2)),
      'businesses'::text, s.store_name, '/store/' || s.subdomain, '-infinity'::timestamptz, 'infinity'::timestamptz
    from public.store_settings s cross join lateral (select s.layout_config->'business_directory' info) d
    join public.profiles p on p.id = s.seller_id
    where s.id = item_id and s.subdomain ~ '^[a-z0-9][a-z0-9-]{0,99}$' and public.following_directory_valid(d.info)
      and (p.role in ('seller','admin') or p.primary_role in ('seller','admin') or exists (
        select 1 from public.user_roles r where r.user_id = p.user_id and r.is_active and r.role = 'seller'));
  elsif kind = 'announcement' then
    return query select a.seller_id, null::text, 'announcements'::text, a.title,
      '/business-updates/' || a.id, '-infinity'::timestamptz, a.created_at + interval '30 days'
    from public.following_announcements a where a.id = item_id and a.status = 'approved';
  end if;
end
$$;

create function public.following_capture(kind text, item_id uuid) returns void
language sql set search_path = '' as $$
  insert into public.following_activity(source, source_id, seller_id, community_key, published_at)
  select kind, item_id, a.seller_id, a.community_key, greatest(now(), a.available_at)
  from public.following_public_activity(kind, item_id) a
  where a.seller_id is not null and a.expires_at > now() and a.path is not null and char_length(btrim(a.title)) > 0
  on conflict (source, source_id) do update
    set seller_id = excluded.seller_id, community_key = excluded.community_key
  where (following_activity.seller_id, following_activity.community_key) is distinct from (excluded.seller_id, excluded.community_key)
$$;

create function public.following_capture_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare record_id uuid;
begin
  record_id := (to_jsonb(new)->>tg_argv[1])::uuid;
  perform public.following_capture(tg_argv[0], record_id);
  return new;
end
$$;

create trigger following_product after insert or update of status, is_active, title, in_stock, stock_quantity, total_inventory,
  service_details, restaurant_special, restaurant_window, local_listing_city, pickup_state, affiliate_enabled, is_promotable, direct_marketplace_listing
  on public.products for each row execute function public.following_capture_change('product','id');
create trigger following_placement after insert or update of storefront_id, product_id
  on public.storefront_products for each row execute function public.following_capture_change('placement','id');
create trigger following_affiliate after insert or update of is_active, product_id
  on public.affiliate_products for each row execute function public.following_capture_change('affiliate','id');
create trigger following_service_review after insert or update of active, approved_details
  on public.service_offer_approvals for each row execute function public.following_capture_change('product','product_id');
create trigger following_restaurant_review after insert or update of active, approved_details
  on public.restaurant_offer_approvals for each row execute function public.following_capture_change('product','product_id');
create trigger following_event after insert or update of status, city, state on public.business_events
  for each row execute function public.following_capture_change('event','id');
create trigger following_promotion after insert or update of cancelled, starts_at, city, state on public.business_promotions
  for each row execute function public.following_capture_change('promotion','id');
create trigger following_classified after insert or update of moderation, availability, expires_at, city, state on public.classified_listings
  for each row execute function public.following_capture_change('classified','id');
create trigger following_directory after insert or update of layout_config, subdomain on public.store_settings
  for each row execute function public.following_capture_change('directory','id');
create trigger following_announcement after update of status on public.following_announcements
  for each row execute function public.following_capture_change('announcement','id');

create function public.following_feed(shopper uuid, category_filter text default null, for_notice boolean default false)
returns table(id bigint, category text, title text, path text, published_at timestamptz, seller_id uuid, community_key text, source_id uuid)
language sql stable set search_path = '' as $$
  with candidates as (
    select f.disabled_categories, a.*, false as via_community
    from public.business_follows f join public.following_activity a on a.seller_id = f.seller_id
    where f.shopper_id = shopper and f.active and (not for_notice or not f.muted) and a.published_at >= greatest(f.followed_at, now() - interval '30 days')
    union all
    select f.disabled_categories, a.*, true
    from public.community_follows f join public.following_activity a on a.community_key = f.community_key
    where f.shopper_id = shopper and f.active and (not for_notice or not f.muted) and a.published_at >= greatest(f.followed_at, now() - interval '30 days')
      and (not for_notice or not exists (select 1 from public.business_follows b where b.shopper_id = shopper and b.seller_id = a.seller_id and b.active and b.muted))
  ), visible as (
    select c.id, p.category, p.title, p.path, c.published_at, c.seller_id, p.community_key, c.source_id
    from candidates c cross join lateral public.following_public_activity(c.source,c.source_id) p
    left join public.following_preferences pref on pref.shopper_id = shopper
    where c.published_at <= now() and p.available_at <= now() and p.expires_at > now() and p.path is not null
      and (not c.via_community or p.community_key = c.community_key)
      and (c.via_community or p.category <> 'businesses')
      and (not c.via_community or p.category not in ('promotions','announcements'))
      and (not for_notice or not (p.category = any(c.disabled_categories) or p.category = any(coalesce(pref.disabled_categories,'{}'))))
      and (not for_notice or not c.via_community or not exists (
        select 1 from public.business_follows b where b.shopper_id = shopper and b.seller_id = c.seller_id and b.active
          and p.category = any(b.disabled_categories)
      ))
      and (category_filter is null or p.category = category_filter)
  )
  select recent.* from (
    select distinct on (v.seller_id, v.category, split_part(v.path, '/', -1)) v.*
    from visible v order by v.seller_id, v.category, split_part(v.path, '/', -1), v.published_at, v.id
  ) recent order by recent.published_at desc, recent.id desc limit 250
$$;

create function public.following_notices(shopper uuid, for_push boolean default false)
returns table(notice_key text, title text, path text, available_at timestamptz, unread boolean, seller_id uuid, community_key text)
language sql stable set search_path = '' as $$
  with prefs as (
    select coalesce(p.cadence,'instant') cadence, coalesce(p.time_zone,'America/Chicago') zone, p.quiet_start, p.quiet_end,
      p.read_before, p.cadence_since
    from (select 1) input left join public.following_preferences p on p.shopper_id = shopper
    where case when for_push then p.push_enabled is true else p.internal_enabled is not false end
  ), local_clock as (
    select f.*, p.*, timezone(p.zone,f.published_at) local_at
    from public.following_feed(shopper,null,true) f cross join prefs p where f.published_at >= coalesce(p.cadence_since,'-infinity')
  ), periods as (
    select c.*, case cadence
      when 'daily' then date_trunc('day',local_at - interval '8 hours') + interval '1 day 8 hours'
      when 'weekly' then date_trunc('week',local_at - interval '8 hours') + interval '7 days 8 hours'
      else local_at end as scheduled
    from local_clock c
  ), ready as (
    select *, timezone(zone, case
      when quiet_start < quiet_end and scheduled::time >= quiet_start and scheduled::time < quiet_end
        then scheduled::date + quiet_end
      when quiet_start > quiet_end and scheduled::time >= quiet_start then (scheduled::date + 1) + quiet_end
      when quiet_start > quiet_end and scheduled::time < quiet_end then scheduled::date + quiet_end
      else scheduled end) as due
    from periods
  ), instant as (
    select r.*, row_number() over (partition by r.seller_id,r.category,date_trunc('hour',due) order by r.published_at,r.id) notice_rank
    from ready r where cadence = 'instant' and due <= now()
  ), notices as (
    select 'activity:' || id as key, r.title, r.path, due, r.read_before, r.seller_id, r.community_key
    from instant r where r.notice_rank <= 3
    union all
    select cadence || ':' || to_char(scheduled, 'YYYY-MM-DD'), case when cadence = 'daily' then 'Daily Beezio summary' else 'Weekly Beezio summary' end,
      '/following?summary=' || cadence || '&before=' || to_char(scheduled, 'YYYY-MM-DD') || '&zone=' || replace(zone,'/','%2F'),
      due, r.read_before, null, null
    from ready r where cadence <> 'instant' and due <= now()
    group by cadence, scheduled, due, r.read_before, zone
  )
  select n.key, n.title, n.path, n.due, r.notice_key is null and n.due > coalesce(n.read_before,'-infinity'), n.seller_id, n.community_key
  from notices n left join public.following_reads r on r.shopper_id = shopper and r.notice_key = n.key
  order by n.due desc, n.key desc limit 150
$$;

-- Poll only opted-in devices, with locked claims to prevent concurrent duplicate pushes.
create function public.following_push_claim(batch_size int default 100)
returns table(subscription_id uuid, endpoint text, p256dh text, auth_secret text, notice_key text, title text, path text, available_at timestamptz)
language sql set search_path = '' as $$
  with queue as (
    select s.id from public.following_push_subscriptions s join public.following_preferences p on p.shopper_id = s.shopper_id
    where p.push_enabled and s.active and s.last_checked_at < now() - interval '3 minutes'
    order by s.last_checked_at, s.id limit greatest(1,least(batch_size,250)) for update of s skip locked
  ), checked as (
    update public.following_push_subscriptions s set last_checked_at = now() from queue q where s.id = q.id returning s.*
  ), pending as (
    select s.id, s.endpoint, s.p256dh, s.auth_secret, n.*
    from checked s
    cross join lateral (
      select v.* from public.following_notices(s.shopper_id,true) v
      where v.unread and v.available_at >= s.subscribed_at and v.available_at > now() - interval '48 hours'
        and not exists (select 1 from public.following_push_deliveries d where d.subscription_id = s.id and d.notice_key = v.notice_key)
      order by v.available_at desc limit 1
    ) n
    join public.following_preferences p on p.shopper_id = s.shopper_id
    cross join lateral (select timezone(p.time_zone,now())::time as local_time) t
    where not coalesce((p.quiet_start < p.quiet_end and t.local_time >= p.quiet_start and t.local_time < p.quiet_end)
      or (p.quiet_start > p.quiet_end and (t.local_time >= p.quiet_start or t.local_time < p.quiet_end)),false)
      and not exists (select 1 from public.following_push_deliveries d where d.subscription_id = s.id and d.created_at > now() - interval '1 hour')
      and (select count(*) from public.following_push_deliveries d where d.subscription_id = s.id and d.created_at > now() - interval '24 hours') < 3
  ), claimed as (
    insert into public.following_push_deliveries(subscription_id,notice_key) select p.id,p.notice_key from pending p
    on conflict do nothing returning following_push_deliveries.subscription_id, following_push_deliveries.notice_key
  )
  select p.id, p.endpoint, p.p256dh, p.auth_secret, p.notice_key, p.title, p.path, p.available_at
  from pending p join claimed c on (c.subscription_id,c.notice_key) = (p.id,p.notice_key)
$$;

create function public.following_set_business(shopper uuid, seller uuid, slug text, follow boolean) returns void
language sql set search_path = '' as $$
  insert into public.business_follows(shopper_id,seller_id,active,page_slug) values(shopper,seller,follow,slug)
  on conflict (shopper_id,seller_id) do update set
    followed_at = case when excluded.active and not business_follows.active then now() else business_follows.followed_at end,
    active = excluded.active, page_slug = coalesce(excluded.page_slug,business_follows.page_slug)
  where business_follows.active is distinct from excluded.active
$$;

create function public.following_set_community(shopper uuid, community_city text, community_state text, follow boolean) returns void
language sql set search_path = '' as $$
  insert into public.community_follows(shopper_id,community_key,city,state,active)
    values(shopper,public.following_community(community_city,community_state),community_city,community_state,follow)
  on conflict (shopper_id,community_key) do update set
    followed_at = case when excluded.active and not community_follows.active then now() else community_follows.followed_at end,
    active = excluded.active
  where community_follows.active is distinct from excluded.active
$$;

create function public.following_analytics(owner_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.business_follows f where f.seller_id = owner_id and f.active),
    'newFollowers', (select count(*) from public.business_follows f where f.seller_id = owner_id and f.active and f.followed_at >= now() - interval '30 days'),
    'engagement', coalesce((select jsonb_object_agg(event,total) from (
      select e.event,count(*) total from public.following_engagement e where e.seller_id = owner_id and e.visited_on >= current_date - 29 group by e.event
    ) counts),'{}')
  )
$$;

create function public.following_admin_stats(search text, page_offset int)
returns jsonb language sql stable set search_path = '' as $$
  with communities as (
    select community_key, min(city) city, min(state) state, count(*) followers
    from public.community_follows where active group by community_key
  ), community_activity as (
    select community_key, count(*) events from public.following_activity
    where published_at between now() - interval '30 days' and now() and community_key is not null group by community_key
  ), directory_communities as (
    select distinct public.following_community(d.info->>'city',d.info->>'state') as community_key
    from public.store_settings s cross join lateral (select s.layout_config->'business_directory' info) d
    where public.following_directory_valid(d.info)
  ), all_communities as (
    select community_key from communities union select community_key from community_activity
    union select community_key from directory_communities where community_key is not null
  ), community_engagement as (
    select item, count(*) clicks from public.following_engagement
    where event = 'notification_community' and visited_on >= current_date - 29 group by item
  )
  select jsonb_build_object(
    'businessFollowers', (select count(*) from public.business_follows where active),
    'communityFollowers', (select count(*) from public.community_follows where active),
    'subscriptions', (select count(*) from public.following_push_subscriptions s join public.following_preferences p using(shopper_id) where p.push_enabled and s.active),
    'notificationClicks', (select count(*) from public.following_reads where opened_at >= now() - interval '30 days'),
    'returningVisitors', (select count(*) from (select visitor_key from public.following_visits
      where visited_on >= current_date - 29 group by visitor_key having count(*) > 1) visits),
    'pushDeliveryFailures', (select count(*) from public.following_push_deliveries where (status = 'failed' or (status = 'claimed' and created_at < now() - interval '10 minutes')) and created_at >= now() - interval '30 days'),
    'communities', coalesce((select jsonb_agg(to_jsonb(result)) from (
      select k.community_key as key, c.city, c.state, coalesce(c.followers,0) followers,
        coalesce(a.events,0) activities, coalesce(e.clicks,0) notification_clicks
      from all_communities k left join communities c using (community_key)
      left join community_activity a using (community_key)
      left join community_engagement e on e.item = k.community_key
      where (k.community_key ilike '%' || replace(search, ',', '') || '%'
        or coalesce(c.city || ' ' || c.state,'') ilike '%' || replace(search, ',', '') || '%'
        or split_part(k.community_key,':',2) || ' ' || split_part(k.community_key,':',1) ilike '%' || replace(search, ',', '') || '%')
      order by followers desc, key offset greatest(0,page_offset) limit 25
    ) result),'[]')
  )
$$;

create function public.following_prune() returns void
language sql set search_path = '' as $$
  delete from public.following_activity where published_at < now() - interval '90 days';
  delete from public.following_reads where read_at < now() - interval '90 days';
  delete from public.following_push_deliveries where created_at < now() - interval '90 days';
  delete from public.following_visits where visited_on < current_date - 90;
  delete from public.following_engagement where visited_on < current_date - 90;
$$;

revoke all on function public.following_community(text,text), public.following_timestamp(text), public.following_profile(uuid), public.following_directory_valid(jsonb),
  public.following_public_activity(text,uuid), public.following_capture(text,uuid), public.following_capture_change(),
  public.following_feed(uuid,text,boolean), public.following_notices(uuid,boolean), public.following_push_claim(int),
  public.following_set_business(uuid,uuid,text,boolean), public.following_set_community(uuid,text,text,boolean),
  public.following_analytics(uuid), public.following_admin_stats(text,int), public.following_prune() from public, anon, authenticated;
grant execute on function public.following_community(text,text), public.following_timestamp(text), public.following_profile(uuid), public.following_directory_valid(jsonb),
  public.following_public_activity(text,uuid), public.following_feed(uuid,text,boolean), public.following_notices(uuid,boolean),
  public.following_push_claim(int), public.following_set_business(uuid,uuid,text,boolean), public.following_set_community(uuid,text,text,boolean),
  public.following_analytics(uuid), public.following_admin_stats(text,int), public.following_prune() to service_role;

create function public.following_register_push(shopper uuid, url text, key text, secret text) returns boolean
language sql set search_path = '' as $$
  with registered as (
    insert into public.following_push_subscriptions(shopper_id,endpoint,p256dh,auth_secret)
    values(shopper,url,key,secret) on conflict (endpoint) do update set
      shopper_id = excluded.shopper_id, active = true,
      subscribed_at = case when following_push_subscriptions.shopper_id = excluded.shopper_id and following_push_subscriptions.active
        then following_push_subscriptions.subscribed_at else now() end,
      last_checked_at = 'epoch'
    where following_push_subscriptions.p256dh = excluded.p256dh and following_push_subscriptions.auth_secret = excluded.auth_secret
    returning id
  ), prefs as (
    insert into public.following_preferences(shopper_id,push_enabled) select shopper,true from registered
    on conflict (shopper_id) do update set push_enabled = true
  )
  select exists (select 1 from registered)
$$;
revoke all on function public.following_register_push(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.following_register_push(uuid,text,text,text) to service_role;

create function public.following_submit_announcement(owner_id uuid, slug text, title_text text, body_text text) returns uuid
language plpgsql set search_path = '' as $$
declare item uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('following-announcement:' || owner_id,0));
  if exists (select 1 from public.following_announcements where seller_id = owner_id and created_at > now() - interval '1 day') then
    return null;
  end if;
  insert into public.following_announcements(seller_id,page_slug,title,body) values(owner_id,slug,title_text,body_text)
  returning id into item;
  return item;
end
$$;
revoke all on function public.following_submit_announcement(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.following_submit_announcement(uuid,text,text,text) to service_role;

insert into public.following_activity(source, source_id, seller_id, community_key, published_at)
select 'product', p.id, a.seller_id, a.community_key, p.created_at
from public.products p cross join lateral public.following_public_activity('product',p.id) a
where p.created_at >= now() - interval '7 days' and p.status = 'active'
  and a.seller_id is not null and a.path is not null and a.expires_at > now()
on conflict (source, source_id) do nothing;

create function public.following_disable_push(shopper uuid) returns void
language sql set search_path = '' as $$
  insert into public.following_preferences(shopper_id,push_enabled) values(shopper,false)
    on conflict (shopper_id) do update set push_enabled = false;
  update public.following_push_subscriptions set active = false where shopper_id = shopper and active;
$$;
revoke all on function public.following_disable_push(uuid) from public, anon, authenticated;
grant execute on function public.following_disable_push(uuid) to service_role;
