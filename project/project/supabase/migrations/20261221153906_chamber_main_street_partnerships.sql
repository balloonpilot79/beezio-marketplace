begin;
-- Private, server-managed records. Chamber codes are invitations, not grants.
create table public.chamber_partners (
 id uuid primary key default gen_random_uuid(),
 applicant_id uuid not null references auth.users(id),
 name text not null check(length(trim(name)) between 3 and 160),
 city text not null check(length(trim(city)) between 1 and 160),
 state text not null check(state ~ '^[A-Z]{2}$'),
 website text not null check(length(website) between 9 and 500 and website ~ '^https://'),
 contact_email text not null check(length(contact_email) between 3 and 254),
 status text not null default 'pending' check(status in ('pending','active','paused','rejected')),
 code text unique check(code ~ '^CH-[A-F0-9]{32}$'),
 review_note text, reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 check(status <> 'active' or code is not null)
);
create unique index chamber_one_active_identity on public.chamber_partners(lower(trim(name)), lower(trim(city)), state)
 where status in ('active','paused');
create unique index chamber_one_application on public.chamber_partners(applicant_id, lower(trim(name)), lower(trim(city)), state);
create table public.chamber_memberships (
 business_id uuid primary key references public.directory_crm_businesses(id),
 claim_id uuid not null unique references public.directory_business_claims(id),
 partner_id uuid not null references public.chamber_partners(id),
 owner_user_id uuid not null references auth.users(id),
 city text not null, state text not null check(state ~ '^[A-Z]{2}$'), zip text not null,
 status text not null default 'pending' check(status in ('pending','verified','revoked','rejected')),
 review_note text, reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
create index chamber_memberships_owner on public.chamber_memberships(owner_user_id);
create index chamber_memberships_partner on public.chamber_memberships(partner_id,status);
create table public.chamber_redemptions (
 promotion_id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.chamber_memberships(business_id),
 owner_user_id uuid not null references auth.users(id),
 placement text not null check(placement in ('daily_deal','featured')),
 city text not null, state text not null, zip text not null,
 starts_at timestamptz not null, ends_at timestamptz not null,
 created_at timestamptz not null default now(),
 benefit_month date not null generated always as (date_trunc('month',starts_at at time zone 'America/Chicago')::date) stored,
 unique(business_id,placement,benefit_month),
 check(ends_at = starts_at + case placement when 'daily_deal' then interval '72 hours' else interval '168 hours' end)
);
-- A deferred FK lets the authorized transaction reserve a redemption first,
-- then insert that exact promotion ID; a failed insert rolls back both.
alter table public.chamber_redemptions add constraint chamber_redemption_promotion
 foreign key(promotion_id) references public.business_promotions(id) deferrable initially deferred;
alter table public.chamber_partners enable row level security;
alter table public.chamber_memberships enable row level security;
alter table public.chamber_redemptions enable row level security;
revoke all on public.chamber_partners, public.chamber_memberships, public.chamber_redemptions from public,anon,authenticated;
grant select,insert,update on public.chamber_partners,public.chamber_memberships to service_role;
grant select,insert on public.chamber_redemptions to service_role;

create function public.chamber_apply(p_owner uuid,p_name text,p_city text,p_state text,p_website text,p_email text)
returns uuid language plpgsql set search_path='' as $$
declare existing uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,93081));
 select id into existing from public.chamber_partners where applicant_id=p_owner
 and lower(trim(name))=lower(trim(p_name)) and lower(trim(city))=lower(trim(p_city)) and state=p_state;
 if found then return existing; end if;
 if (select count(*) from public.chamber_partners where applicant_id=p_owner and created_at>now()-interval '24 hours')>=3
   then raise exception 'Daily chamber application limit reached'; end if;
 insert into public.chamber_partners(applicant_id,name,city,state,website,contact_email)
 values(p_owner,trim(p_name),trim(p_city),p_state,p_website,p_email) returning id into existing;
 return existing;
end $$;
revoke all on function public.chamber_apply(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.chamber_apply(uuid,text,text,text,text,text) to service_role;

create function public.chamber_is_admin(p_user uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from public.user_roles r where r.user_id=p_user and r.role='admin' and r.is_active)
$$;
create function public.chamber_review_partner(p_id uuid,p_reviewer uuid,p_action text,p_note text)
returns text language plpgsql set search_path='' as $$
declare p public.chamber_partners;
begin
 if not public.chamber_is_admin(p_reviewer) then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_note is null or length(trim(p_note)) not between 12 and 1500 then raise exception 'Record verification details'; end if;
 select * into strict p from public.chamber_partners where id=p_id for update;
 if p_action='activate' and p.status in ('pending','paused') then
   update public.chamber_partners set status='active',code=coalesce(code,'CH-'||upper(replace(gen_random_uuid()::text,'-',''))),
    reviewed_by=p_reviewer,reviewed_at=now(),review_note=trim(p_note) where id=p_id;
 elsif p_action='rotate' and p.status='active' then
   update public.chamber_partners set code='CH-'||upper(replace(gen_random_uuid()::text,'-','')),
     reviewed_by=p_reviewer,reviewed_at=now(),review_note=trim(p_note) where id=p_id;
 elsif (p_action='pause' and p.status='active') or (p_action='reject' and p.status='pending') then
   update public.chamber_partners set status=case p_action when 'pause' then 'paused' else 'rejected' end,
    reviewed_by=p_reviewer,reviewed_at=now(),review_note=trim(p_note) where id=p_id;
 else raise exception 'Invalid chamber state transition'; end if;
 return (select status from public.chamber_partners where id=p_id);
end $$;

create function public.chamber_request_membership(p_owner uuid,p_claim uuid,p_code text)
returns uuid language plpgsql set search_path='' as $$
declare p public.chamber_partners; b public.directory_crm_businesses; c public.directory_business_claims; m public.chamber_memberships;
begin
 select * into p from public.chamber_partners where code=upper(trim(p_code)) and status='active' for share;
 if not found then raise exception 'Chamber invitation unavailable'; end if;
 select * into c from public.directory_business_claims where id=p_claim and claimant_id=p_owner and status='approved' for share;
 if not found then raise exception 'An approved business claim is required'; end if;
 select * into strict b from public.directory_crm_businesses where id=c.business_id for update;
 if b.store_id is null or not exists(select 1 from public.profiles s where s.id=b.owner_profile_id and (s.user_id=p_owner or s.id=p_owner))
   then raise exception 'The approved business must have a linked storefront'; end if;
 if length(coalesce(trim(b.listing->>'city'),'')) not between 1 and 100 or coalesce(b.listing->>'state','') !~ '^[A-Z]{2}$'
    or coalesce(b.listing->'directory'->>'zip','') !~ '^[0-9]{5}$'
   then raise exception 'Verified home town is unavailable'; end if;
 select * into m from public.chamber_memberships where business_id=b.id for update;
 if found then
   if m.owner_user_id=p_owner and m.partner_id=p.id and m.claim_id=c.id and m.status in ('pending','verified') then return b.id; end if;
   raise exception 'This business already has a chamber membership record; contact support';
 end if;
 insert into public.chamber_memberships(business_id,claim_id,partner_id,owner_user_id,city,state,zip)
 values(b.id,c.id,p.id,p_owner,trim(b.listing->>'city'),b.listing->>'state',coalesce(b.listing->'directory'->>'zip',''));
 return b.id;
end $$;

create function public.chamber_review_membership(p_business uuid,p_reviewer uuid,p_action text,p_note text)
returns text language plpgsql set search_path='' as $$
declare m public.chamber_memberships; next_status text;
begin
 if not public.chamber_is_admin(p_reviewer) then raise exception 'Admin access required' using errcode='42501'; end if;
 if p_note is null or length(trim(p_note)) not between 12 and 1500 then raise exception 'Record how active dues-paying membership was independently verified'; end if;
 select * into strict m from public.chamber_memberships where business_id=p_business for update;
 if p_action='verify' and m.status in ('pending','revoked','rejected') and exists(select from public.chamber_partners where id=m.partner_id and status='active')
   and exists(select from public.directory_business_claims where id=m.claim_id and claimant_id=m.owner_user_id and status='approved')
 then next_status:='verified';
 elsif p_action='reject' and m.status='pending' then next_status:='rejected';
 elsif p_action='revoke' and m.status='verified' then next_status:='revoked';
 else raise exception 'Invalid membership state transition'; end if;
 update public.chamber_memberships set status=next_status,review_note=trim(p_note),reviewed_by=p_reviewer,reviewed_at=now() where business_id=p_business;
 return next_status;
end $$;

-- Check exact reserved promotion; ordinary paid and legacy promotions do not
-- gain any new privileges. Recheck active partner, verification and ownership.
create function public.chamber_promotion_matches(p_id uuid,p_owner uuid,p_placement text,p_city text,p_state text,p_zip text,p_start timestamptz,p_end timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.chamber_redemptions r join public.chamber_memberships m on m.business_id=r.business_id
   join public.chamber_partners p on p.id=m.partner_id
   join public.directory_business_claims c on c.id=m.claim_id
   join public.directory_crm_businesses b on b.id=m.business_id
   join public.profiles s on s.id=b.owner_profile_id
  where r.promotion_id=p_id and r.owner_user_id=p_owner and m.owner_user_id=p_owner
   and r.placement=p_placement and r.city=p_city and r.state=p_state and r.zip=p_zip
   and r.starts_at=p_start and r.ends_at=p_end and m.status='verified' and p.status='active'
   and c.status='approved' and c.claimant_id=p_owner and c.business_id=m.business_id
   and (s.user_id=p_owner or s.id=p_owner) and b.store_id is not null
   and trim(b.listing->>'city')=m.city and b.listing->>'state'=m.state
   and b.listing->'directory'->>'zip'=m.zip
 )
$$;

-- The existing access guards recognize only the transaction-reserved row.
create or replace function public.guard_directory_featured_promotion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.chamber_promotion_matches(new.id,new.owner_user_id,new.placement,new.city,new.state,new.zip,new.starts_at,new.ends_at) then
    new.directory_powerhouse_required := true;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if (new.owner_user_id, new.placement, new.directory_powerhouse_required)
      is not distinct from (old.owner_user_id, old.placement, old.directory_powerhouse_required) then
      return new;
    end if;
  end if;
  new.directory_powerhouse_required := false;
  if new.placement <> 'featured' then return new; end if;

  if exists (select 1 from public.business_ad_checkouts c
    where c.id = new.ad_checkout_id and c.owner_user_id = new.owner_user_id
      and c.placement = 'featured' and c.directory_legacy_featured_capture and c.paypal_capture_id is not null)
    or ((select auth.uid()) is null and exists (select 1 from public.recurring_ad_payments p join public.recurring_ads a on a.id = p.ad_id
      where p.id = new.id and a.owner_user_id = new.owner_user_id and a.directory_legacy_featured_subscription
        and p.blocked_at is null and new.city = a.city and new.state = a.state and new.zip = a.zip
        and new.starts_at = p.charged_at and new.ends_at = p.charged_at + interval '1 month')) then
    return new;
  end if;
  if public.has_directory_powerhouse(new.owner_user_id) is not true then
    raise exception 'Featured placement requires an approved claim and active Growth or Dominance membership.' using errcode = '42501';
  end if;
  new.directory_powerhouse_required := true;
  return new;
end;
$$;

create or replace function public.guard_b2b_daily_deal_route() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if public.chamber_promotion_matches(new.id,new.owner_user_id,new.placement,new.city,new.state,new.zip,new.starts_at,new.ends_at) then
    return new;
  end if;
  if new.placement='daily_deal' and new.ad_checkout_id is null
    and exists(select from public.b2b_businesses b where b.owner_user_id=new.owner_user_id) then
    raise exception 'Schedule this Daily Deal from your Business plan dashboard.' using errcode='42501';
  end if;
  return new;
end $$;

-- Existing view calls this helper for deal spotlight and Featured visibility.
create or replace function public.directory_can_read_featured_promotion(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.business_promotions p where p.id=p_id
 and not p.cancelled and p.starts_at<=now() and p.ends_at>now()
 and (public.has_directory_powerhouse(p.owner_user_id)
      or public.chamber_promotion_matches(p.id,p.owner_user_id,p.placement,p.city,p.state,p.zip,p.starts_at,p.ends_at))
 and (not exists(select 1 from public.chamber_redemptions r where r.promotion_id=p.id)
      or public.chamber_promotion_matches(p.id,p.owner_user_id,p.placement,p.city,p.state,p.zip,p.starts_at,p.ends_at)))
$$;

-- Surface the chamber-only scope and explicitly qualify the home-town Featured
-- showcase; the older view marks only Daily Deals as spotlight eligible.
create or replace view public.public_directory_promotions with (security_barrier=true) as
 select p.id,p.owner_user_id,p.product_id,p.title,p.description,p.city,p.state,p.zip,
 p.placement,p.starts_at,p.ends_at,p.image_url,p.cancelled,p.beezio_exclusive,
 case when p.placement='daily_deal' or exists(select 1 from public.chamber_redemptions r where r.promotion_id=p.id)
      then public.directory_can_read_featured_promotion(p.id) else false end as directory_spotlight_eligible,
 exists(select 1 from public.chamber_redemptions r where r.promotion_id=p.id) as chamber_home_town_only
 from public.business_promotions p
 where not p.cancelled and p.starts_at<=now() and p.ends_at>now()
 and (not p.directory_powerhouse_required or public.directory_can_read_featured_promotion(p.id));

-- Existing production check caps every Daily Deal at 24 hours. Keep that
-- limit for ordinary placements and allow up to 72 hours only for an exact
-- chamber reservation; the trigger runs on INSERT and UPDATE, not only paid routing.
alter table public.business_promotions drop constraint business_promotions_check1;
alter table public.business_promotions add constraint business_promotions_check1 check (
 (placement='daily_deal' and ends_at-starts_at<=interval '72 hours')
 or (placement='featured' and ends_at-starts_at<=interval '168 hours')
);
create function public.chamber_guard_daily_duration() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.placement='daily_deal' and new.ends_at-new.starts_at>interval '24 hours' then
   if tg_op='UPDATE' then
     -- Existing grant may be cancelled even after membership is revoked.
     if (new.id,new.owner_user_id,new.placement,new.city,new.state,new.zip,new.starts_at,new.ends_at)
        is not distinct from
        (old.id,old.owner_user_id,old.placement,old.city,old.state,old.zip,old.starts_at,old.ends_at)
        and exists(select 1 from public.chamber_redemptions where promotion_id=old.id) then
       return new;
     end if;
   end if;
   if not public.chamber_promotion_matches(new.id,new.owner_user_id,new.placement,new.city,new.state,new.zip,new.starts_at,new.ends_at)
     then raise exception 'Ordinary Daily Deals cannot exceed 24 hours' using errcode='42501'; end if;
 end if;
 return new;
end $$;
revoke all on function public.chamber_guard_daily_duration() from public,anon,authenticated;
create trigger chamber_z_daily_duration before insert or update on public.business_promotions
 for each row execute function public.chamber_guard_daily_duration();

-- Do not allow even privileged edits to turn a welcome grant into other-town
-- or extended promotion. Cancellation remains possible.
create function public.chamber_guard_redemption_update() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.chamber_redemptions where promotion_id=old.id) and
 (new.id,new.owner_user_id,new.placement,new.city,new.state,new.zip,new.starts_at,new.ends_at,new.ad_checkout_id,new.directory_powerhouse_required)
 is distinct from
 (old.id,old.owner_user_id,old.placement,old.city,old.state,old.zip,old.starts_at,old.ends_at,old.ad_checkout_id,old.directory_powerhouse_required)
 then raise exception 'Chamber welcome placement scope and duration are locked'; end if;
 return new;
end $$;
create trigger chamber_redemption_update before update on public.business_promotions
 for each row execute function public.chamber_guard_redemption_update();

create function public.chamber_redeem(p_owner uuid,p_business uuid,p_placement text,p_title text,p_description text,p_image text,p_benefit_month date)
returns uuid language plpgsql set search_path='' as $$
declare m public.chamber_memberships; existing uuid; rid uuid; start_time timestamptz:=now(); end_time timestamptz;
 current_month date:=date_trunc('month',start_time at time zone 'America/Chicago')::date;
begin
 if p_placement is null or p_placement not in ('daily_deal','featured') then raise exception 'Invalid placement'; end if;
 if p_benefit_month is distinct from current_month then raise exception 'The benefit month changed; refresh and try again'; end if;
 if p_title is null or length(trim(p_title)) not between 1 and 150 or
    p_description is null or length(trim(p_description)) not between 1 and 1000 or
    p_image is null or length(p_image) not between 9 and 1000 or p_image !~ '^https://'
    then raise exception 'Enter a real offer or business title, description and HTTPS photo'; end if;
 select * into m from public.chamber_memberships where business_id=p_business and owner_user_id=p_owner for update;
 if not found or m.status<>'verified' then raise exception 'Verified chamber membership required'; end if;
 perform 1 from public.chamber_partners where id=m.partner_id and status='active' for share;
 if not found then raise exception 'Chamber partnership inactive'; end if;
 select promotion_id into existing from public.chamber_redemptions where business_id=p_business and placement=p_placement and benefit_month=current_month;
 if found then return existing; end if;
 if exists(select 1 from public.chamber_redemptions where business_id=p_business and placement=p_placement and ends_at>start_time) then
   raise exception 'Wait until your previous monthly placement ends'; end if;
 end_time:=start_time+case p_placement when 'daily_deal' then interval '72 hours' else interval '168 hours' end;
 insert into public.chamber_redemptions(business_id,owner_user_id,placement,city,state,zip,starts_at,ends_at)
 values(m.business_id,p_owner,p_placement,m.city,m.state,m.zip,start_time,end_time) returning promotion_id into rid;
 if not public.chamber_promotion_matches(rid,p_owner,p_placement,m.city,m.state,m.zip,start_time,end_time) then
   raise exception 'Business claim or home-town verification is no longer valid';
 end if;
 insert into public.business_promotions(id,owner_user_id,placement,title,description,city,state,zip,image_url,starts_at,ends_at,directory_powerhouse_required)
 values(rid,p_owner,p_placement,trim(p_title),trim(p_description),m.city,m.state,m.zip,p_image,start_time,end_time,true);
 return rid;
end $$;

revoke all on function public.chamber_is_admin(uuid),public.chamber_review_partner(uuid,uuid,text,text),
 public.chamber_request_membership(uuid,uuid,text),public.chamber_review_membership(uuid,uuid,text,text),
 public.chamber_redeem(uuid,uuid,text,text,text,text,date),
 public.chamber_promotion_matches(uuid,uuid,text,text,text,text,timestamptz,timestamptz),
 public.chamber_guard_redemption_update() from public,anon,authenticated;
grant execute on function public.chamber_is_admin(uuid),public.chamber_review_partner(uuid,uuid,text,text),
 public.chamber_request_membership(uuid,uuid,text),public.chamber_review_membership(uuid,uuid,text,text),
 public.chamber_redeem(uuid,uuid,text,text,text,text,date),
 public.chamber_promotion_matches(uuid,uuid,text,text,text,text,timestamptz,timestamptz) to service_role;
commit;
