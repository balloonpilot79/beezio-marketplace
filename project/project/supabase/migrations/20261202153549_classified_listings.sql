create table public.classified_verifications (
  owner_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('property','vehicle')),
  business_name text not null check (char_length(trim(business_name)) between 2 and 150),
  license_number text not null check (char_length(trim(license_number)) between 2 and 80),
  license_state text not null check (license_state ~ '^[A-Z]{2}$'),
  status text not null default 'review' check (status in ('review','verified','rejected')),
  updated_at timestamptz not null default now(),
  primary key (owner_id, kind)
);

create table public.classified_settings (
  id boolean primary key default true check (id),
  free_listings integer not null default 5 check (free_listings between 0 and 10000),
  listing_cents integer not null default 100 check (listing_cents between 0 and 1000000),
  duration_days integer not null default 30 check (duration_days between 1 and 365),
  featured_cents integer not null default 0 check (featured_cents between 0 and 1000000),
  expanded_reach_cents integer not null default 0 check (expanded_reach_cents between 0 and 1000000),
  package_cents integer[] not null default array[1000,2500,5000,10000]
    check (cardinality(package_cents) = 4 and array_position(package_cents, null) is null
      and 0 < all(package_cents) and 1000000 >= all(package_cents)),
  fees_enabled boolean not null default false,
  billing_review_reference text not null default '',
  property_targeting_enabled boolean not null default false,
  targeting_review_reference text not null default '',
  max_radius integer not null default 500 check (max_radius between 250 and 3000),
  check (not fees_enabled or char_length(trim(billing_review_reference)) >= 10),
  check (not property_targeting_enabled or char_length(trim(targeting_review_reference)) >= 10)
);
insert into public.classified_settings default values;

create table public.classified_listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  kind text not null,
  category text not null,
  title text not null check (char_length(trim(title)) between 3 and 150),
  description text not null check (char_length(trim(description)) between 3 and 10000),
  price_cents integer not null check (price_cents >= 0),
  city text not null check (char_length(trim(city)) between 1 and 100),
  state text not null check (state ~ '^[A-Z]{2}$'),
  county text not null default '' check (char_length(county) <= 100),
  zip text not null check (zip ~ '^[0-9]{5}$'),
  address text not null default '' check (char_length(address) <= 200),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 4000),
  photos text[] not null check (cardinality(photos) between 1 and 12 and array_position(photos, null) is null
    and array_to_string(photos, chr(10)) ~ '^https://[^[:space:]]+(\nhttps://[^[:space:]]+)*$'
    and char_length(array_to_string(photos, '')) <= 18000),
  business_name text not null check (char_length(business_name) between 2 and 150),
  agent_name text not null default '' check (char_length(agent_name) <= 150),
  contact_email text not null default '' check (contact_email = '' or contact_email ~ '^[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  contact_phone text not null default '' check (contact_phone = '' or contact_phone ~ '^\+?[0-9]{10,15}$'),
  external_url text not null default '' check (external_url = '' or external_url ~ '^https://[^[:space:]]+$'),
  test_drive_url text not null default '' check (test_drive_url = '' or test_drive_url ~ '^https://[^[:space:]]+$'),
  reach text not null default 'local' check (reach in ('local','10','25','50','100','250','custom','cities','counties','state','nationwide')),
  radius_miles integer check (radius_miles between 1 and 3000),
  targets text[] not null default '{}' check (cardinality(targets) <= 25 and array_position(targets,null) is null),
  availability text not null default 'available' check (availability in ('available','pending','sold','unavailable')),
  moderation text not null default 'review' check (moderation in ('review','approved','rejected')),
  featured_until timestamptz,
  featured_paid boolean not null default false,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (owner_id, kind) references public.classified_verifications(owner_id, kind) on delete cascade,
  check (contact_email <> '' or contact_phone <> ''),
  check ((latitude is null) = (longitude is null)),
  check ((radius_miles is not null) = (reach in ('10','25','50','100','250','custom'))),
  check (radius_miles is null or (latitude is not null and (reach = 'custom' or radius_miles::text = reach))),
  check ((cardinality(targets) > 0) = (reach in ('cities','counties'))),
  check (char_length(array_to_string(targets, '')) <= 3000),
  check (kind <> 'property' or char_length(trim(agent_name)) > 0),
  check (
    (kind = 'property' and category in ('homes','farmland','recreation','lots','acreages','commercial','industrial','rentals','multifamily','auction'))
    or (kind = 'vehicle' and category in ('cars','trucks','suvs','vans','motorcycles','rv','commercial_vehicle'))
  )
);
create index classified_inventory on public.classified_listings(owner_id, kind, updated_at desc);
create index classified_public_search on public.classified_listings(kind, state, updated_at desc) where moderation = 'approved';
create index classified_public_expiration on public.classified_listings(expires_at) where moderation = 'approved';

create table public.classified_reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.classified_listings on delete cascade,
  reporter_id uuid not null references auth.users on delete cascade,
  reason text not null check (char_length(trim(reason)) between 5 and 2000),
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id)
);
create table public.classified_engagement (
  listing_id uuid not null references public.classified_listings on delete cascade,
  day date not null default current_date,
  event text not null check (event in ('view','share','contact','external','test_drive')),
  region text not null default '' check (region = '' or region ~ '^[A-Z]{2}$'),
  total bigint not null default 1 check (total > 0),
  primary key (listing_id, day, event, region)
);
create table public.classified_credit_ledger (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users on delete cascade,
  listing_id uuid references public.classified_listings on delete set null,
  cents integer not null,
  reason text not null check (reason in ('credit','listing','reach','featured')),
  reference text,
  created_at timestamptz not null default now(),
  check ((reason = 'credit' and cents > 0 and reference is not null) or (reason <> 'credit' and cents <= 0))
);
create unique index classified_credit_reference on public.classified_credit_ledger(reference) where reason = 'credit';
create index classified_credit_owner on public.classified_credit_ledger(owner_id);

alter table public.classified_listings enable row level security;
alter table public.classified_verifications enable row level security;
alter table public.classified_settings enable row level security;
alter table public.classified_reports enable row level security;
alter table public.classified_engagement enable row level security;
alter table public.classified_credit_ledger enable row level security;
revoke all on public.classified_listings, public.classified_verifications, public.classified_settings,
  public.classified_reports, public.classified_engagement, public.classified_credit_ledger from anon, authenticated;

create function public.classified_is_role(allowed text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles r join auth.users u on u.id = r.user_id
    where r.user_id = auth.uid() and r.is_active and r.role = any(allowed) and u.email_confirmed_at is not null)
$$;
revoke all on function public.classified_is_role(text[]) from public, anon;
grant execute on function public.classified_is_role(text[]) to authenticated;

create policy classified_own_listings on public.classified_listings for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.classified_is_role(array['admin'])));
create policy classified_own_verifications on public.classified_verifications for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.classified_is_role(array['admin'])));
create policy classified_admin_settings on public.classified_settings for all to authenticated
  using ((select public.classified_is_role(array['admin']))) with check ((select public.classified_is_role(array['admin'])));
create policy classified_admin_reports on public.classified_reports for all to authenticated
  using ((select public.classified_is_role(array['admin']))) with check ((select public.classified_is_role(array['admin'])));
create policy classified_own_engagement on public.classified_engagement for select to authenticated using (exists (
  select 1 from public.classified_listings where id = listing_id and owner_id = (select auth.uid())
));
create policy classified_own_credits on public.classified_credit_ledger for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.classified_is_role(array['admin'])));
grant select on public.classified_listings, public.classified_verifications, public.classified_settings,
  public.classified_reports, public.classified_engagement, public.classified_credit_ledger to authenticated;
grant update on public.classified_settings to authenticated;
grant update(resolved) on public.classified_reports to authenticated;

create function public.classified_public(l public.classified_listings) returns boolean
language sql stable set search_path = '' as $$
  select l.moderation = 'approved' and l.availability in ('available','pending','sold') and l.expires_at > now()
    and exists (select 1 from public.classified_verifications v
      where (v.owner_id,v.kind) = (l.owner_id,l.kind) and v.status = 'verified')
$$;
revoke all on function public.classified_public(public.classified_listings) from public, anon, authenticated;

create function public.classified_detail(listing_id uuid) returns setof public.classified_listings
language sql stable security definer set search_path = '' as $$
  select l.* from public.classified_listings l where l.id = listing_id and public.classified_public(l)
$$;
create function public.classified_search(
  listing_kind text default null, category_filter text default null, query_text text default null,
  city_filter text default null, state_filter text default null, county_filter text default null,
  sort_by text default 'newest', page_offset integer default 0, page_size integer default 24,
  business_owner uuid default null
) returns setof public.classified_listings
language sql stable security definer set search_path = '' as $$
  select l.* from public.classified_listings l
  where l.moderation = 'approved' and l.expires_at > now() and public.classified_public(l) and l.availability <> 'sold'
    and (listing_kind is null or l.kind = listing_kind)
    and (business_owner is null or (l.owner_id = business_owner and l.availability = 'available'))
    and (coalesce(category_filter,'') = '' or l.category = category_filter)
    and (coalesce(city_filter,'') = '' or lower(l.city) = lower(trim(city_filter)))
    and (coalesce(state_filter,'') = '' or l.state = upper(trim(state_filter)))
    and (coalesce(county_filter,'') = '' or lower(l.county) = lower(trim(county_filter)))
    and (coalesce(query_text,'') = '' or strpos(lower(concat_ws(' ', l.title, l.description, l.business_name,
       l.city, l.county, l.details::text)), lower(left(trim(query_text),150))) > 0)
  order by case when sort_by = 'price_low' then l.price_cents end asc,
    case when sort_by = 'price_high' then l.price_cents end desc, l.updated_at desc, l.id
  limit greatest(1, least(page_size, 60)) offset greatest(0, least(page_offset, 100000))
$$;

create function public.classified_store_inventory(business_owner uuid) returns setof public.classified_listings
language sql stable security definer set search_path = '' as $$
  select inventory.* from (values ('property'), ('vehicle')) kinds(kind)
  cross join lateral (
    select l.* from public.classified_listings l
    where l.owner_id = business_owner and l.kind = kinds.kind
      and l.availability = 'available' and l.moderation = 'approved' and l.expires_at > now()
      and public.classified_public(l)
    order by l.updated_at desc, l.id limit 8
  ) inventory
$$;

create function public.classified_featured(
  area_city text, area_state text, area_county text default '', area_zip text default '',
  area_lat double precision default null, area_lon double precision default null
) returns setof public.classified_listings
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select l.*, case when l.featured_until > now() then 1 else 0 end as sponsored,
      md5(l.id::text || ':' || floor(extract(epoch from now()) / 3600)::text) as rotation
    from public.classified_listings l cross join public.classified_settings cfg
    where l.moderation = 'approved' and l.expires_at > now() and public.classified_public(l) and l.availability = 'available' and (
      (l.state = area_state and (lower(l.city) = lower(area_city) or l.zip = area_zip))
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
    select id, kind, sponsored, rotation,
      row_number() over (partition by kind, sponsored, category order by rotation) as category_rank,
      row_number() over (partition by kind, sponsored, owner_id order by rotation) as owner_rank
    from eligible
  ), chosen as (
    select id, row_number() over (partition by kind order by sponsored desc, owner_rank, category_rank, rotation) as slot
    from ranked
  )
  select l.* from chosen join public.classified_listings l using(id) where slot <= 8 order by slot, l.kind
$$;
revoke all on function public.classified_detail(uuid),
  public.classified_search(text,text,text,text,text,text,text,integer,integer,uuid),
  public.classified_featured(text,text,text,text,double precision,double precision), public.classified_store_inventory(uuid) from public;
grant execute on function public.classified_detail(uuid),
  public.classified_search(text,text,text,text,text,text,text,integer,integer,uuid),
  public.classified_featured(text,text,text,text,double precision,double precision), public.classified_store_inventory(uuid) to anon, authenticated;

create function public.classified_request_verification(listing_kind text, name text, license text, state_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  insert into public.classified_verifications(owner_id, kind, business_name, license_number, license_state)
    values (auth.uid(), listing_kind, trim(name), trim(license), upper(trim(state_code)))
  on conflict (owner_id, kind) do update set business_name = excluded.business_name,
    license_number = excluded.license_number, license_state = excluded.license_state,
    status = 'review', updated_at = now()
  where classified_verifications.status <> 'verified';
  if not found then raise exception 'Contact Beezio to update verified business information.'; end if;
end;
$$;

create function public.classified_save(listing_id uuid, fields jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  incoming public.classified_listings;
  prior public.classified_listings;
  v public.classified_verifications;
  cfg public.classified_settings;
  result uuid;
  allowed_fields text[];
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  incoming := jsonb_populate_record(null::public.classified_listings, fields);
  select * into v from public.classified_verifications
    where owner_id = auth.uid() and kind = incoming.kind and status = 'verified' for share;
  if not found then raise exception 'An approved business verification is required.'; end if;
  select * into cfg from public.classified_settings;
  if incoming.kind = 'property' and not cfg.property_targeting_enabled and incoming.reach not in ('local','state','nationwide') then
    raise exception 'This real estate advertising area requires an approved targeting review.';
  end if;
  if incoming.radius_miles > cfg.max_radius then raise exception 'The selected radius exceeds the current Beezio limit.'; end if;
  incoming.targets := array(select distinct case when incoming.reach = 'counties' then
    regexp_replace(lower(trim(t)), ' county, ', ', ') else lower(trim(t)) end
    from unnest(coalesce(incoming.targets,'{}')) t order by 1);
  if exists (select 1 from unnest(incoming.targets) t where t !~ '^.{1,100}, [a-z]{2}$') then
    raise exception 'Enter each target as City, ST or County, ST.';
  end if;
  incoming.details := coalesce(incoming.details, '{}');
  allowed_fields := case
    when incoming.kind = 'vehicle' then array['year','make','model','trim','mileage','condition','transmission','fuel','vin']
    when incoming.category in ('homes','rentals','multifamily') then array['bedrooms','bathrooms','sqft','lot_size','price_type']
    when incoming.category in ('commercial','industrial') then array['sqft','acreage','property_type','zoning','price_type']
    when incoming.category = 'auction' then array['property_type','acreage','sqft','land_use','improvements']
    else array['acreage','tillable','per_acre','land_use','improvements'] end;
  if jsonb_typeof(incoming.details) <> 'object' then raise exception 'Invalid listing details.'; end if;
  if exists (
    select 1 from jsonb_each(incoming.details) where key <> all(allowed_fields) or jsonb_typeof(value) <> 'string'
  ) then raise exception 'Listing details must match the selected category.'; end if;
  if exists (select 1 from jsonb_each_text(incoming.details)
    where key in ('bedrooms','bathrooms','sqft','acreage','tillable','per_acre','year','mileage')
      and value !~ '^[0-9]+([.][0-9]+)?$') then raise exception 'Enter valid numerical listing details.'; end if;
  if incoming.category in ('farmland','recreation','lots','acreages') and (
    not (incoming.details ? 'acreage') or trim(coalesce(incoming.county,'')) = ''
  ) then raise exception 'Enter the county and total acreage for a land listing.'; end if;
  if incoming.details ? 'tillable' and (incoming.details->>'tillable')::numeric > (incoming.details->>'acreage')::numeric
    then raise exception 'Tillable acreage cannot exceed total acreage.'; end if;
  if incoming.kind = 'vehicle' and (
    coalesce(incoming.details->>'year','') !~ '^[0-9]{4}$'
    or coalesce(incoming.details->>'mileage','') !~ '^[0-9]+$'
    or trim(coalesce(incoming.details->>'make','')) = '' or trim(coalesce(incoming.details->>'model','')) = ''
    or coalesce(incoming.details->>'condition','') not in ('New','Used')
    or (coalesce(incoming.details->>'vin','') <> '' and incoming.details->>'vin' !~ '^[A-HJ-NPR-Z0-9]{17}$')
  ) then raise exception 'Enter a vehicle year, make, model, mileage, new or used condition and a valid VIN if supplied.'; end if;
  if listing_id is not null then
    select * into prior from public.classified_listings where id = listing_id and owner_id = auth.uid() for update;
    if not found or prior.kind <> incoming.kind then raise exception 'Listing unavailable.'; end if;
    update public.classified_listings set category = incoming.category,
      title = incoming.title, description = incoming.description, price_cents = incoming.price_cents,
      city = incoming.city, state = incoming.state, county = coalesce(incoming.county,''),
      zip = incoming.zip, address = coalesce(incoming.address,''), latitude = incoming.latitude, longitude = incoming.longitude,
      photos = incoming.photos, details = incoming.details, agent_name = coalesce(incoming.agent_name,''),
      business_name = v.business_name, contact_email = coalesce(incoming.contact_email,''), contact_phone = coalesce(incoming.contact_phone,''),
      external_url = coalesce(incoming.external_url,''), test_drive_url = coalesce(incoming.test_drive_url,''),
      reach = incoming.reach, radius_miles = incoming.radius_miles, targets = incoming.targets,
      availability = incoming.availability, moderation = 'review', updated_at = now()
      where id = listing_id returning id into result;
  else
    insert into public.classified_listings(owner_id, kind, category, title, description, price_cents,
      city, state, county, zip, address, latitude, longitude, photos, details, business_name, agent_name,
      contact_email, contact_phone, external_url, test_drive_url, reach, radius_miles, targets, availability)
    values (auth.uid(), incoming.kind, incoming.category, incoming.title, incoming.description, incoming.price_cents,
      incoming.city, incoming.state, coalesce(incoming.county,''), incoming.zip, coalesce(incoming.address,''),
      incoming.latitude, incoming.longitude, incoming.photos, incoming.details, v.business_name, coalesce(incoming.agent_name,''),
      coalesce(incoming.contact_email,''), coalesce(incoming.contact_phone,''), coalesce(incoming.external_url,''),
      coalesce(incoming.test_drive_url,''), incoming.reach, incoming.radius_miles, incoming.targets, incoming.availability)
    returning id into result;
  end if;
  return result;
end;
$$;

create function public.classified_owner_status(listing_id uuid, new_status text, request_renewal boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  update public.classified_listings set availability = new_status,
    moderation = case when request_renewal then 'review' else moderation end, updated_at = now()
  where id = listing_id and owner_id = auth.uid()
    and (not request_renewal or expires_at <= now());
  if not found then raise exception 'Listing unavailable or still within its current advertising period.'; end if;
end;
$$;

create function public.classified_admin_verify(business_owner uuid, listing_kind text, decision text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.classified_is_role(array['admin']) then raise exception 'Admin access required.'; end if;
  update public.classified_verifications set status = decision, updated_at = now()
    where owner_id = business_owner and kind = listing_kind;
  if not found then raise exception 'Verification request unavailable.'; end if;
end;
$$;

create function public.classified_admin_credit(business_owner uuid, amount_cents integer, payment_reference text)
returns void language plpgsql security definer set search_path = '' as $$
declare cfg public.classified_settings;
begin
  if not public.classified_is_role(array['admin']) then raise exception 'Admin access required.'; end if;
  select * into cfg from public.classified_settings;
  if not cfg.fees_enabled then raise exception 'Listing fees are disabled.'; end if;
  if amount_cents is null or amount_cents <> all(cfg.package_cents) or char_length(trim(coalesce(payment_reference,''))) < 4 then
    raise exception 'Select a configured package and enter a verified payment reference.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(business_owner::text, 7190));
  insert into public.classified_credit_ledger(owner_id,cents,reason,reference)
    values (business_owner,amount_cents,'credit',trim(payment_reference));
end;
$$;

create table public.classified_ad_authorizations (
  listing_id uuid primary key references public.classified_listings on delete cascade,
  base_quote integer,
  reach_quote integer,
  feature_quote integer,
  feature_days integer,
  updated_at timestamptz not null default now()
);
alter table public.classified_ad_authorizations enable row level security;
revoke all on public.classified_ad_authorizations from anon, authenticated;
grant select on public.classified_ad_authorizations to authenticated;
create policy classified_admin_ad_quotes on public.classified_ad_authorizations for select to authenticated
  using ((select public.classified_is_role(array['admin'])));

create function public.classified_authorize_ad(
  id_filter uuid, max_listing_cents integer, max_reach_cents integer,
  requested_feature_days integer default null, max_feature_cents integer default null
) returns void language plpgsql security definer set search_path = '' as $$
declare cfg public.classified_settings;
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  perform 1 from public.classified_listings where id = id_filter and owner_id = auth.uid() for update;
  if not found then raise exception 'Listing unavailable.'; end if;
  select * into cfg from public.classified_settings;
  if not cfg.fees_enabled then raise exception 'Listing fees are disabled.'; end if;
  if max_listing_cents is distinct from cfg.listing_cents or max_reach_cents is distinct from cfg.expanded_reach_cents
    or (requested_feature_days is not null and (requested_feature_days not between 1 and 365
      or max_feature_cents is distinct from cfg.featured_cents)) then
    raise exception 'Advertising prices or terms have changed. Refresh and review the current prices.';
  end if;
  insert into public.classified_ad_authorizations(listing_id,base_quote,reach_quote,feature_quote,feature_days)
  values (id_filter,max_listing_cents,max_reach_cents,max_feature_cents,requested_feature_days)
  on conflict (listing_id) do update set base_quote = excluded.base_quote, reach_quote = excluded.reach_quote,
    feature_quote = excluded.feature_quote, feature_days = excluded.feature_days, updated_at = now();
end;
$$;
revoke all on function public.classified_authorize_ad(uuid,integer,integer,integer,integer) from public;
grant execute on function public.classified_authorize_ad(uuid,integer,integer,integer,integer) to authenticated;

create function public.classified_admin_listing(
  listing_id uuid, decision text default null, feature_days integer default null, expire_now boolean default false
) returns void language plpgsql security definer set search_path = '' as $$
declare
  l public.classified_listings;
  cfg public.classified_settings;
  ad_quote public.classified_ad_authorizations;
  expires timestamptz;
  base_charge integer := 0;
  reach_charge integer := 0;
  feature_charge integer := 0;
  new_term boolean;
  buy_reach boolean;
begin
  if not public.classified_is_role(array['admin']) then raise exception 'Admin access required.'; end if;
  select * into l from public.classified_listings where id = listing_id for update;
  if not found then raise exception 'Listing unavailable.'; end if;
  if decision is not null and decision not in ('approved','review','rejected') then raise exception 'Invalid decision.'; end if;
  if feature_days is not null and feature_days not between 0 and 365 then raise exception 'Invalid featured placement period.'; end if;
  select * into cfg from public.classified_settings;
  perform pg_advisory_xact_lock(hashtextextended(l.owner_id::text, 7190));
  expires := l.expires_at;
  new_term := decision = 'approved' and (expires is null or expires <= now()) and not expire_now;
  if decision = 'approved' then
    if not exists (select 1 from public.classified_verifications
      where owner_id = l.owner_id and kind = l.kind and status = 'verified') then
      raise exception 'Verify the listing business before approval.';
    end if;
    if l.kind = 'property' and not cfg.property_targeting_enabled and l.reach not in ('local','state','nationwide') then
      raise exception 'Approve a housing advertising review before allowing this advertising reach.';
    end if;
  end if;
  if new_term then expires := now() + make_interval(days => cfg.duration_days); end if;
  if expire_now then expires := now(); end if;
  if feature_days > 0 and (coalesce(decision,l.moderation) <> 'approved' or l.availability <> 'available' or expires is null or expires <= now()) then
    raise exception 'Only an available, approved listing can be featured.';
  end if;
  buy_reach := cfg.fees_enabled and decision = 'approved' and not expire_now and l.reach <> 'local' and (
    new_term or not exists (select 1 from public.classified_credit_ledger c
      where c.listing_id = l.id and c.reason = 'reach' and c.reference = extract(epoch from expires)::text)
  );
  if cfg.fees_enabled then
    if new_term and (select count(distinct c.listing_id) from public.classified_credit_ledger c
        where c.owner_id = l.owner_id and c.reason = 'listing') >= cfg.free_listings then
      base_charge := cfg.listing_cents;
    end if;
    if cfg.fees_enabled and new_term and exists (select 1 from public.classified_credit_ledger c
        where c.listing_id = l.id and c.reason = 'listing') then base_charge := cfg.listing_cents; end if;
    if buy_reach then reach_charge := cfg.expanded_reach_cents; end if;
    if feature_days > 0 then feature_charge := cfg.featured_cents; end if;
    select * into ad_quote from public.classified_ad_authorizations a where a.listing_id = l.id;
    if (base_charge > 0 and base_charge > coalesce(ad_quote.base_quote,-1))
      or (reach_charge > 0 and reach_charge > coalesce(ad_quote.reach_quote,-1))
      or (feature_charge > 0 and (feature_charge > coalesce(ad_quote.feature_quote,-1)
        or ad_quote.feature_days is distinct from feature_days)) then
      raise exception 'The business must authorize these advertising charges.';
    end if;
    if base_charge + reach_charge + feature_charge > (select coalesce(sum(cents),0)
      from public.classified_credit_ledger where owner_id = l.owner_id) then
      raise exception 'The business has insufficient listing credit.';
    end if;
    if new_term then insert into public.classified_credit_ledger(owner_id,listing_id,cents,reason) values
      (l.owner_id,l.id,-base_charge,'listing'); end if;
    if buy_reach then insert into public.classified_credit_ledger(owner_id,listing_id,cents,reason,reference) values
      (l.owner_id,l.id,-reach_charge,'reach',extract(epoch from expires)::text); end if;
    if feature_days > 0 then insert into public.classified_credit_ledger(owner_id,listing_id,cents,reason) values
      (l.owner_id,l.id,-feature_charge,'featured'); end if;
    if new_term or buy_reach or feature_days > 0 then
      update public.classified_ad_authorizations set
        base_quote = case when new_term then null else base_quote end,
        reach_quote = case when buy_reach then null else reach_quote end,
        feature_quote = case when classified_admin_listing.feature_days > 0 then null else feature_quote end,
        feature_days = case when classified_admin_listing.feature_days > 0 then null else classified_ad_authorizations.feature_days end
      where classified_ad_authorizations.listing_id = l.id;
    end if;
  end if;
  update public.classified_listings set moderation = coalesce(decision, l.moderation), expires_at = expires,
    featured_until = case when expire_now or feature_days = 0 then null
      when feature_days > 0 then least(expires, now() + make_interval(days => feature_days)) else l.featured_until end,
    featured_paid = case when expire_now or feature_days = 0 then false when feature_days > 0 then feature_charge > 0 else l.featured_paid end,
    updated_at = now()
  where id = l.id;
end;
$$;

create function public.classified_report(listing_id uuid, report_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in to report a listing.'; end if;
  if not exists (select 1 from public.classified_detail(listing_id)) then raise exception 'Listing unavailable.'; end if;
  insert into public.classified_reports(listing_id, reporter_id, reason) values (listing_id,auth.uid(),trim(report_reason))
    on conflict do nothing;
end;
$$;

create table public.classified_engagement_dedupe (
  bucket timestamptz not null,
  listing_id uuid not null references public.classified_listings on delete cascade,
  event text not null,
  visitor_key text not null,
  primary key (bucket, listing_id, event, visitor_key)
);
alter table public.classified_engagement_dedupe enable row level security;
revoke all on public.classified_engagement_dedupe from anon, authenticated;

create function public.classified_track(listing_id uuid, event_name text, visitor_key text, region_code text default '') returns void
language sql security definer set search_path = '' as $$
  with expired as (
    delete from public.classified_engagement_dedupe where bucket < now() - interval '2 days'
  ), accepted as (
    insert into public.classified_engagement_dedupe(bucket,listing_id,event,visitor_key)
      select date_trunc('hour',now()), l.id, event_name, classified_track.visitor_key
        from public.classified_detail(listing_id) l
      where event_name in ('view','share','contact','external','test_drive')
        and classified_track.visitor_key ~ '^[a-f0-9]{64}$'
    on conflict do nothing returning classified_engagement_dedupe.listing_id
  )
  insert into public.classified_engagement(listing_id,event,region)
    select accepted.listing_id, event_name, case when region_code ~ '^[A-Z]{2}$' then region_code else '' end from accepted
  on conflict on constraint classified_engagement_pkey do update set total = classified_engagement.total + 1
$$;

alter table public.business_events add column classified_listing_id uuid references public.classified_listings on delete cascade;
create index business_events_classified_listing on public.business_events(classified_listing_id);

create function public.classified_event_visible(listing_id uuid, business_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.classified_detail(listing_id)
    where owner_id = business_owner and kind = 'property' and availability = 'available')
$$;
create policy classified_linked_event_visibility on public.business_events as restrictive for select to anon, authenticated
  using (classified_listing_id is null or owner_user_id = (select auth.uid())
    or public.classified_event_visible(classified_listing_id,owner_user_id));
grant select(classified_listing_id) on public.business_events to anon, authenticated;

create function public.classified_guard_event() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.classified_listing_id is distinct from new.classified_listing_id then
    raise exception 'A linked open house cannot be moved to another listing.';
  end if;
  if new.classified_listing_id is not null and (
    new.event_type <> 'business' or (new.status = 'published' and not
    public.classified_event_visible(new.classified_listing_id,new.owner_user_id))
  ) then raise exception 'Open houses require an available, approved property listing.'; end if;
  return new;
end;
$$;
create trigger classified_guard_event before insert or update on public.business_events
  for each row execute function public.classified_guard_event();

create function public.classified_open_house(listing_id uuid, opens_at timestamptz, closes_at timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare l public.classified_listings;
declare result uuid;
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  select * into l from public.classified_detail(listing_id)
    where owner_id = auth.uid() and kind = 'property' and availability = 'available';
  if not found or l.address = '' then raise exception 'An available, approved property with a street address is required.'; end if;
  if opens_at <= now() or closes_at <= opens_at or closes_at > l.expires_at then
    raise exception 'Choose a future time that ends before the listing expires.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(listing_id::text, 7191));
  select id into result from public.business_events where classified_listing_id = listing_id
    and starts_at = opens_at and ends_at = closes_at and status = 'published' limit 1;
  if found then return result; end if;
  insert into public.business_events(owner_user_id,title,description,venue,city,state,zip,starts_at,ends_at,image_url,status,event_type,classified_listing_id)
  values (l.owner_id, left('Open house · ' || l.title, 150), 'Hosted by ' || l.business_name, l.address, l.city, l.state,l.zip,
    opens_at,closes_at,l.photos[1],'published','business',l.id)
  returning id into result;
  return result;
end;
$$;

revoke all on function public.classified_request_verification(text,text,text,text), public.classified_save(uuid,jsonb),
  public.classified_owner_status(uuid,text,boolean), public.classified_admin_verify(uuid,text,text),
  public.classified_admin_credit(uuid,integer,text), public.classified_admin_listing(uuid,text,integer,boolean),
  public.classified_report(uuid,text), public.classified_track(uuid,text,text,text),
  public.classified_event_visible(uuid,uuid), public.classified_guard_event(),
  public.classified_open_house(uuid,timestamptz,timestamptz) from public;
grant execute on function public.classified_request_verification(text,text,text,text), public.classified_save(uuid,jsonb),
  public.classified_owner_status(uuid,text,boolean), public.classified_admin_verify(uuid,text,text),
  public.classified_admin_credit(uuid,integer,text), public.classified_admin_listing(uuid,text,integer,boolean),
  public.classified_report(uuid,text), public.classified_open_house(uuid,timestamptz,timestamptz) to authenticated;
grant execute on function public.classified_event_visible(uuid,uuid) to anon, authenticated;
grant execute on function public.classified_track(uuid,text,text,text) to service_role;

create function public.classified_reach_options() returns table(property_targeting_enabled boolean, max_radius integer, fees_enabled boolean, listing_cents integer, expanded_reach_cents integer, featured_cents integer, free_listings integer)
language sql stable security definer set search_path = '' as $$
  select property_targeting_enabled, max_radius, fees_enabled, listing_cents, expanded_reach_cents, featured_cents, free_listings from public.classified_settings
$$;
revoke all on function public.classified_reach_options() from public;
grant execute on function public.classified_reach_options() to authenticated;

create function public.classified_owner_stats(id_filter uuid)
returns table(event text, region text,total bigint)
language sql stable security definer set search_path = '' as $$
  select e.event, e.region, sum(e.total)::bigint from public.classified_engagement e
  join public.classified_listings l on l.id = e.listing_id
  where l.owner_id = auth.uid() and e.listing_id = id_filter and e.day >= current_date - 29
  group by e.event, e.region
$$;
revoke all on function public.classified_owner_stats(uuid) from public;
grant execute on function public.classified_owner_stats(uuid) to authenticated;

create function public.classified_owner_credit_balance() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(cents),0)::bigint from public.classified_credit_ledger where owner_id = auth.uid()
$$;
revoke all on function public.classified_owner_credit_balance() from public;
grant execute on function public.classified_owner_credit_balance() to authenticated;
