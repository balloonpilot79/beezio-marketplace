-- Standard local property listings stay free regardless of vehicle billing.
create or replace function public.classified_authorize_ad(
  id_filter uuid, max_listing_cents integer, max_reach_cents integer,
  requested_feature_days integer default null, max_feature_cents integer default null
) returns void language plpgsql security definer set search_path = '' as $$
declare cfg public.classified_settings;
        listing_kind text;
begin
  if not public.classified_is_role(array['seller','admin']) then raise exception 'Business access required.'; end if;
  select kind into listing_kind from public.classified_listings where id = id_filter and owner_id = auth.uid() for update;
  if not found then raise exception 'Listing unavailable.'; end if;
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
  use_vehicle_fees := l.kind = 'vehicle' and cfg.fees_enabled;
  if l.kind = 'property' and coalesce(feature_days,0) > 0 then
    raise exception 'Paid property upgrades are not available.';
  end if;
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
