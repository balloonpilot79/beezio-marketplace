create or replace function public.classified_town_nearby(
  area_city text, area_state text, area_county text default '', area_zip text default '',
  area_lat double precision default null, area_lon double precision default null
) returns table (id uuid, kind text, title text, price_cents numeric, city text, state text, zip text)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select l.*,
      case when l.state = area_state and (lower(l.city) = lower(area_city) or (area_zip <> '' and l.zip = area_zip)) then 0
           when l.state = area_state then 1 else 2 end as town_scope,
      case when area_lat between -90 and 90 and area_lon between -180 and 180
                  and l.latitude between -90 and 90 and l.longitude between -180 and 180 then
        power(sin(radians(l.latitude - area_lat) / 2), 2)
          + cos(radians(area_lat)) * cos(radians(l.latitude)) * power(sin(radians(l.longitude - area_lon) / 2), 2)
      end as distance_order,
      case when l.featured_until > now() then 1 else 0 end as sponsored,
      md5(l.id::text || ':' || floor(extract(epoch from now()) / 3600)::text) as rotation
    from public.classified_listings l cross join public.classified_settings cfg
    where l.moderation = 'approved' and l.expires_at > now() and public.classified_public(l) and l.availability = 'available' and (
      (l.state = area_state and (lower(l.city) = lower(area_city) or (area_zip <> '' and l.zip = area_zip)))
      or l.reach = 'nationwide'
      or (l.reach = 'state' and l.state = area_state)
      or ((l.kind = 'vehicle' or cfg.property_targeting_enabled) and (
        (l.reach = 'cities' and lower(area_city || ', ' || area_state) = any(l.targets))
        or (l.reach = 'counties' and area_county <> '' and lower(regexp_replace(area_county, ' county$', '', 'i') || ', ' || area_state) = any(l.targets))
        or (l.radius_miles is not null and area_lat between -90 and 90 and area_lon between -180 and 180
          and l.radius_miles <= cfg.max_radius
          and abs(l.latitude - area_lat) <= l.radius_miles / 69.0
          and 7917.6 * asin(least(1.0, sqrt(
            power(sin(radians(l.latitude - area_lat) / 2), 2)
            + cos(radians(area_lat)) * cos(radians(l.latitude)) * power(sin(radians(l.longitude - area_lon) / 2), 2)
          ))) <= l.radius_miles)
      ))
    )
  ), ranked as (
    select eligible.id, eligible.kind, sponsored, rotation, town_scope, distance_order,
      row_number() over (partition by eligible.kind, sponsored, category order by rotation) as category_rank,
      row_number() over (partition by eligible.kind, sponsored, owner_id order by rotation) as owner_rank
    from eligible
  ), chosen as (
    select ranked.id, row_number() over (partition by ranked.kind order by town_scope, distance_order nulls last, sponsored desc, owner_rank, category_rank, rotation, ranked.id) as slot
    from ranked
  )
  select l.id, l.kind::text, l.title::text, l.price_cents::numeric, l.city::text, l.state::text, l.zip::text
  from chosen join public.classified_listings l on l.id = chosen.id where slot <= 8 order by slot, l.kind
$$;
revoke all on function public.classified_town_nearby(text,text,text,text,double precision,double precision) from public;
grant execute on function public.classified_town_nearby(text,text,text,text,double precision,double precision) to anon, authenticated;
