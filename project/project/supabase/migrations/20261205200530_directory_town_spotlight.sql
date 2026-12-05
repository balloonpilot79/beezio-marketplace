begin;

-- Capability is the existing, server-controlled directory publisher JWT claim.
-- The build receives only public card fields and verified town-specific claims.
create function public.directory_publisher_spotlight_markets(p_after text default '') returns setof text
language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt() -> 'app_metadata' ->> 'directory_publisher') is distinct from 'true' then
    raise exception 'Directory publisher access required.' using errcode = '42501';
  end if;
  return query
    select distinct b.market from public.directory_crm_businesses b
    where b.owner_profile_id is not null and b.market > coalesce(p_after,'')
      and b.market ~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-z]{2}$' and char_length(b.market) <= 100
    order by b.market limit 12;
end;
$$;

create function public.directory_publisher_town_spotlight(p_market text, p_city text, p_state text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
  city_key text := lower(regexp_replace(btrim(coalesce(p_city,'')), '[[:space:]]+', ' ', 'g'));
begin
  if (auth.jwt() -> 'app_metadata' ->> 'directory_publisher') is distinct from 'true' then
    raise exception 'Directory publisher access required.' using errcode = '42501';
  end if;
  if p_market is null or p_market !~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-z]{2}$' or char_length(p_market) > 100
    or p_state is null or p_state !~ '^[A-Z]{2}$' or right(p_market,2) <> lower(p_state)
    or char_length(city_key) not between 1 and 100 then
    raise exception 'Invalid directory municipality.' using errcode = '22023';
  end if;
  with claims as materialized (
    select b.source_id, p.id as profile_id, p.user_id,
      case when s.subdomain ~ '^[a-z0-9][a-z0-9-]{0,99}$'
        then '/store/' || s.subdomain else null end as store_path
    from public.directory_crm_businesses b
    join public.profiles p on p.id = b.owner_profile_id
    join public.directory_business_claims c on c.business_id = b.id
      and c.status = 'approved' and c.claimant_id in (p.id,p.user_id)
    left join public.store_settings s on s.id = b.store_id
    where b.market = p_market
  ), owners as materialized (
    select distinct c.profile_id,c.user_id from claims c
    where public.has_directory_powerhouse(c.profile_id)
  ), products_for_town as (
    select p.id, left(p.title,160) as title, (to_jsonb(p.images)->>0) as image_url
    from public.products p
    where p.is_active is true and p.status = 'active' and p.is_digital is not true
      and p.service_details is null and p.restaurant_special is not true
      and p.id <> '721f1a14-645b-4aee-97b2-ec9ae780eeca'
      and p.in_stock is not false and (p.track_inventory is false or coalesce(p.stock_quantity,p.total_inventory,1) > 0)
      and ( (p.is_promotable is not false and p.affiliate_enabled is not false)
        or (p.direct_marketplace_listing is true and p.affiliate_enabled is false) )
      and exists (select 1 from owners o where p.seller_id in (o.profile_id,o.user_id))
      and (case when p.pickup_mode in ('pickup','both') or p.local_listing_city is not null then
        lower(regexp_replace(btrim(coalesce(p.local_listing_city,'')), '[[:space:]]+', ' ', 'g')) = city_key
        and upper(btrim(p.pickup_state)) = p_state else true end)
    order by p.id limit 3
  ), live_deals as (
    select d.id, left(d.title,160) as title, d.image_url, d.ends_at as expires_at
    from public.business_promotions d
    where d.placement = 'daily_deal' and not d.cancelled and d.starts_at <= now() and d.ends_at > now()
      and d.state = p_state and lower(regexp_replace(btrim(d.city), '[[:space:]]+', ' ', 'g')) = city_key
      and exists (select 1 from owners o where d.owner_user_id in (o.profile_id,o.user_id))
      and (d.product_id is null or exists (select 1 from public.products p
        where p.id = d.product_id and p.is_active is true and p.status = 'active'
          and p.in_stock is not false and (p.track_inventory is false or coalesce(p.stock_quantity,p.total_inventory,1) > 0)
          and p.id <> '721f1a14-645b-4aee-97b2-ec9ae780eeca'
          and exists (select 1 from owners o where p.seller_id in (o.profile_id,o.user_id)
            and d.owner_user_id in (o.profile_id,o.user_id))))
    order by d.ends_at,d.id limit 3
  ), verified_inventory as (
    select l.id, l.kind, left(l.title,160) as title, (to_jsonb(l.photos)->>0) as image_url,
      l.price_cents, l.expires_at, l.updated_at
    from public.classified_listings l
    where l.availability = 'available' and public.classified_public(l)
      and l.state = p_state and lower(regexp_replace(btrim(l.city), '[[:space:]]+', ' ', 'g')) = city_key
      and exists (select 1 from owners o where l.owner_id in (o.profile_id,o.user_id))
  ), vehicle_cards as (
    select id,title,image_url,price_cents,expires_at from verified_inventory where kind = 'vehicle'
      order by updated_at desc,id limit 3
  ), property_cards as (
    select id,title,image_url,price_cents,expires_at from verified_inventory where kind = 'property'
      order by updated_at desc,id limit 3
  )
  select jsonb_build_object(
    'products', coalesce((select jsonb_agg(to_jsonb(p)) from products_for_town p),'[]'::jsonb),
    'deals', coalesce((select jsonb_agg(to_jsonb(d)) from live_deals d),'[]'::jsonb),
    'vehicles', coalesce((select jsonb_agg(to_jsonb(v)) from vehicle_cards v),'[]'::jsonb),
    'properties', coalesce((select jsonb_agg(to_jsonb(p)) from property_cards p),'[]'::jsonb),
    'claims', coalesce((select jsonb_agg(jsonb_build_object('source_id', c.source_id, 'path', c.store_path))
      from (select source_id, store_path from claims order by source_id limit 500) c),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.directory_publisher_spotlight_markets(text),
  public.directory_publisher_town_spotlight(text,text,text) from public,anon,authenticated;
grant execute on function public.directory_publisher_spotlight_markets(text),
  public.directory_publisher_town_spotlight(text,text,text) to authenticated;
commit;
