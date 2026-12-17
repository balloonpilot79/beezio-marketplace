-- Owner-posted classifieds stay free and contact-only. Existing professional
-- inventory, verification, permissions and ad terms keep their original rules.
begin;
alter table public.classified_listings
  add column private_owner boolean not null default false,
  add column verified_listing_kind text generated always as (
    case when private_owner then null::text else kind end
  ) stored;
alter table public.classified_listings
  drop constraint classified_listings_owner_id_kind_fkey,
  add constraint classified_listings_professional_verification_fk
    foreign key (owner_id, verified_listing_kind)
    references public.classified_verifications(owner_id, kind) on delete cascade;
do $$
declare agent_rule text;
begin
  select conname into strict agent_rule from pg_catalog.pg_constraint
  where conrelid = 'public.classified_listings'::regclass and contype = 'c'
    and pg_catalog.pg_get_constraintdef(oid) like '%char_length(TRIM(BOTH FROM agent_name)) > 0%';
  execute format('alter table public.classified_listings drop constraint %I', agent_rule);
end
$$;
alter table public.classified_listings
  add constraint classified_property_representative_check
  check (private_owner or kind <> 'property' or char_length(trim(agent_name)) > 0),
  add constraint classified_private_owner_contact_check
  check (not private_owner or (business_name = 'Private owner' and trim(agent_name) <> ''
    and external_url = '' and test_drive_url = '' and not featured_paid));
create or replace function public.classified_save(listing_id uuid, fields jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  incoming public.classified_listings;
  prior public.classified_listings;
  v public.classified_verifications;
  cfg public.classified_settings;
  result uuid;
  allowed_fields text[];
  is_private boolean;
  display_business text;
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  incoming := jsonb_populate_record(null::public.classified_listings, fields);
  if listing_id is not null then
    select * into prior from public.classified_listings where id = listing_id and owner_id = auth.uid() for update;
    if not found or prior.kind <> incoming.kind then raise exception 'Listing unavailable.'; end if;
  end if;
  is_private := coalesce(incoming.private_owner, prior.private_owner, false);
  if listing_id is not null and prior.private_owner is distinct from is_private then
    raise exception 'A published listing cannot switch between private owner and professional.';
  end if;
  if is_private then
    if not coalesce(fields->'owner_attestation' = 'true'::jsonb, false) then
      raise exception 'Confirm you own the item or are its landlord and are not listing for someone else.';
    end if;
    display_business := 'Private owner';
    incoming.external_url := '';
    incoming.test_drive_url := '';
  else
    select * into v from public.classified_verifications
      where owner_id = auth.uid() and kind = incoming.kind and status = 'verified' for share;
    if not found then raise exception 'An approved business verification is required for professional listings.'; end if;
    display_business := v.business_name;
  end if;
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
    update public.classified_listings set category = incoming.category,
      title = incoming.title, description = incoming.description, price_cents = incoming.price_cents,
      city = incoming.city, state = incoming.state, county = coalesce(incoming.county,''),
      zip = incoming.zip, address = coalesce(incoming.address,''), latitude = incoming.latitude, longitude = incoming.longitude,
      photos = incoming.photos, details = incoming.details, agent_name = coalesce(incoming.agent_name,''),
      business_name = display_business, contact_email = coalesce(incoming.contact_email,''), contact_phone = coalesce(incoming.contact_phone,''),
      external_url = coalesce(incoming.external_url,''), test_drive_url = coalesce(incoming.test_drive_url,''),
      reach = incoming.reach, radius_miles = incoming.radius_miles, targets = incoming.targets,
      availability = incoming.availability, moderation = 'review', updated_at = now()
      where id = listing_id returning id into result;
  else
    insert into public.classified_listings(owner_id, kind, category, title, description, price_cents,
      city, state, county, zip, address, latitude, longitude, photos, details, business_name, agent_name,
      contact_email, contact_phone, external_url, test_drive_url, reach, radius_miles, targets, availability, private_owner)
    values (auth.uid(), incoming.kind, incoming.category, incoming.title, incoming.description, incoming.price_cents,
      incoming.city, incoming.state, coalesce(incoming.county,''), incoming.zip, coalesce(incoming.address,''),
      incoming.latitude, incoming.longitude, incoming.photos, incoming.details, display_business, coalesce(incoming.agent_name,''),
      coalesce(incoming.contact_email,''), coalesce(incoming.contact_phone,''), coalesce(incoming.external_url,''),
      coalesce(incoming.test_drive_url,''), incoming.reach, incoming.radius_miles, incoming.targets, incoming.availability, is_private)
    returning id into result;
  end if;
  return result;
end;
$$;

create or replace function public.classified_public(l public.classified_listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select l.moderation = 'approved' and l.availability in ('available','pending','sold') and l.expires_at > now()
    and (l.private_owner or (exists (select 1 from public.classified_verifications v
      where (v.owner_id,v.kind) = (l.owner_id,l.kind) and v.status = 'verified')
    and (not exists (select 1 from public.b2b_businesses b where b.owner_user_id=l.owner_id and b.created_at <= l.created_at)
      or public.b2b_classified_active_plan(l.owner_id,l.kind))))
$$;

create or replace function public.guard_b2b_classified_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  joined_at timestamptz;
  allowed_count integer;
  used_count bigint;
  excluding_id uuid;
begin
  if new.private_owner then return new; end if;
  select b.created_at into joined_at from public.b2b_businesses b where b.owner_user_id = new.owner_id;
  if joined_at is null or new.created_at < joined_at then return new; end if;
  -- Closing, selling, and rejecting inventory never require payment.
  if new.availability not in ('available','pending') or new.moderation = 'rejected'
    or coalesce(new.expires_at, 'infinity'::timestamptz) <= now() then return new; end if;
  if tg_op = 'UPDATE' then
    excluding_id := old.id;
    -- Editing an existing row cannot increase inventory usage. Expired or
    -- closed listings still need entitlement approval to reactivate.
    if new.owner_id = old.owner_id and new.kind = old.kind and
      old.availability in ('available','pending') and old.moderation <> 'rejected'
      and coalesce(old.expires_at, 'infinity'::timestamptz) > now() then return new; end if;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text, 240601));
  if not public.b2b_classified_active_plan(new.owner_id, new.kind) then
    raise exception 'An active plan for this listing type is required for new business inventory.' using errcode = '42501';
  end if;
  select e.max_listings into allowed_count from public.business_entitlements e
    where e.owner_user_id = new.owner_id and e.status = 'active' and e.period_end > now()
      and ((new.kind = 'property' and e.plan_slug in ('re_agent', 're_brokerage'))
        or (new.kind = 'vehicle' and e.plan_slug in ('auto_independent', 'auto_franchise')))
    for share;
  if not found then
    raise exception 'Business listing entitlement is not active.' using errcode = '42501';
  end if;
  if allowed_count is null then return new; end if;
  select count(*) into used_count from public.classified_listings l
    where not l.private_owner and l.owner_id = new.owner_id and l.kind = new.kind and l.id is distinct from excluding_id
      and l.availability in ('available','pending') and l.moderation <> 'rejected'
      and coalesce(l.expires_at, 'infinity'::timestamptz) > now();
  if used_count >= allowed_count then
    raise exception 'Your business plan has reached its active inventory limit (%).', allowed_count using errcode = '23514';
  end if;
  return new;
end
$$;

create or replace function public.classified_admin_listing(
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
  use_vehicle_fees boolean;
begin
  if not public.classified_is_role(array['admin']) then raise exception 'Admin access required.'; end if;
  select * into l from public.classified_listings where id = listing_id for update;
  if not found then raise exception 'Listing unavailable.'; end if;
  if decision is not null and decision not in ('approved','review','rejected') then raise exception 'Invalid decision.'; end if;
  if feature_days is not null and feature_days not between 0 and 365 then raise exception 'Invalid featured placement period.'; end if;
  select * into cfg from public.classified_settings;
  use_vehicle_fees := not l.private_owner and l.kind = 'vehicle' and cfg.fees_enabled;
  if l.private_owner and coalesce(feature_days,0) > 0 then
    raise exception 'Private owner listings do not support paid upgrades.';
  end if;
  if l.kind = 'property' and coalesce(feature_days,0) > 0 then
    raise exception 'Paid property upgrades are not available.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(l.owner_id::text, 7190));
  expires := l.expires_at;
  new_term := decision = 'approved' and (expires is null or expires <= now()) and not expire_now;
  if decision = 'approved' then
    if not l.private_owner and not exists (select 1 from public.classified_verifications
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
  buy_reach := use_vehicle_fees and decision = 'approved' and not expire_now and l.reach <> 'local' and (
    new_term or not exists (select 1 from public.classified_credit_ledger c
      where c.listing_id = l.id and c.reason = 'reach' and c.reference = extract(epoch from expires)::text)
  );
  if use_vehicle_fees then
    if new_term and (select count(distinct c.listing_id) from public.classified_credit_ledger c
        where c.owner_id = l.owner_id and c.reason = 'listing') >= cfg.free_listings then
      base_charge := cfg.listing_cents;
    end if;
    if use_vehicle_fees and new_term and exists (select 1 from public.classified_credit_ledger c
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
create or replace function public.classified_authorize_ad(
  id_filter uuid, max_listing_cents integer, max_reach_cents integer,
  requested_feature_days integer default null, max_feature_cents integer default null
) returns void language plpgsql security definer set search_path = '' as $$
declare cfg public.classified_settings;
        listing_kind text;
        is_private boolean;
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  select kind, private_owner into listing_kind, is_private from public.classified_listings where id = id_filter and owner_id = auth.uid() for update;
  if not found then raise exception 'Listing unavailable.'; end if;
  if is_private then raise exception 'Private owner listings are free and do not support paid upgrades.'; end if;
  if listing_kind = 'property' then raise exception 'Standard property listings are free. Paid property upgrades are not available.'; end if;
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
commit;
