begin;
alter table public.intro_business_grants add column id uuid not null default gen_random_uuid() unique;
alter table public.business_promotions add column intro_grant_id uuid unique references public.intro_business_grants(id);
-- All legacy promotions retain NULL marker; grants are private, exact, immutable.
create function public.intro_matches_promotion(p public.business_promotions)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.intro_business_grants g
    where g.id=p.intro_grant_id and g.confirmed_at is not null
      and g.owner_id=p.owner_user_id and p.placement=(case g.placement when 'featured_business' then 'featured' else 'daily_deal' end)
      and p.starts_at=g.starts_at and p.ends_at=g.ends_at and p.ad_checkout_id is null
      and p.product_id is null and coalesce(p.beezio_exclusive,false)=false
      and public.intro_verified_owner(g.business_id,g.owner_id))
$$;
create function public.guard_intro_promotion() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.intro_grant_id is not null then raise exception 'Cancel introductory placements rather than deleting.' using errcode='42501'; end if;
    return old;
  end if;
  if tg_op='UPDATE' then
    if old.intro_grant_id is not null or new.intro_grant_id is not null then
      if (new.intro_grant_id,new.owner_user_id,new.placement,new.starts_at,new.ends_at,new.ad_checkout_id,new.product_id,new.beezio_exclusive,new.title,new.description,new.city,new.state,new.zip,new.image_url)
        is distinct from (old.intro_grant_id,old.owner_user_id,old.placement,old.starts_at,old.ends_at,old.ad_checkout_id,old.product_id,old.beezio_exclusive,old.title,old.description,old.city,old.state,old.zip,old.image_url)
        or (old.cancelled and not new.cancelled) then raise exception 'Introductory placement is immutable.' using errcode='42501'; end if;
    end if;
    return new;
  end if;
  if new.intro_grant_id is not null and (public.is_beezio_admin() is not true or auth.uid() is null
    or not public.intro_matches_promotion(new)) then
    raise exception 'Exact confirmed introductory grant and administrator required.' using errcode='42501';
  end if;
  return new;
end $$;
create trigger a_intro_grant_promotion_guard before insert or update or delete on public.business_promotions
  for each row execute function public.guard_intro_promotion();
create or replace function public.guard_directory_featured_promotion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.intro_grant_id is not null and public.intro_matches_promotion(new) then
    new.directory_powerhouse_required := false;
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
  if new.intro_grant_id is not null and public.intro_matches_promotion(new) then return new; end if;
  if new.placement='daily_deal' and new.ad_checkout_id is null
    and exists(select from public.b2b_businesses b where b.owner_user_id=new.owner_user_id) then
    raise exception 'Schedule this Daily Deal from your Business plan dashboard.' using errcode='42501';
  end if;
  return new;
end $$;

create function public.intro_can_read_promotion_at(pid uuid, at_time timestamptz)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.business_promotions p where p.id=pid and p.intro_grant_id is not null
    and p.starts_at<=at_time and p.ends_at>at_time and not p.cancelled and public.intro_matches_promotion(p))
$$;
create function public.intro_can_read_promotion(pid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.intro_can_read_promotion_at(pid,now())
$$;
create or replace view public.public_directory_promotions with (security_barrier = true) as
  select p.id, p.owner_user_id, p.product_id, p.title, p.description, p.city, p.state, p.zip,
    p.placement, p.starts_at, p.ends_at, p.image_url, p.cancelled, p.beezio_exclusive,
    case when p.placement = 'daily_deal' then public.directory_can_read_featured_promotion(p.id) else false end
      as directory_spotlight_eligible
  from public.business_promotions p
  where not p.cancelled and p.starts_at <= now() and p.ends_at > now()
    and (p.intro_grant_id is null or public.intro_can_read_promotion(p.id))
    and (not p.directory_powerhouse_required or public.directory_can_read_featured_promotion(p.id));


create policy intro_promotion_public_read on public.business_promotions as restrictive for select to anon, authenticated
 using (intro_grant_id is null or owner_user_id=auth.uid() or public.intro_can_read_promotion(id));
-- Admin supplies reviewed placement content, not arbitrary owner/time/amount.
-- Unique grant FK guarantees only one publication, even on duplicate retries.
create function public.intro_publish_grant_at(gid uuid, p_title text, p_description text, p_city text, p_state text, p_zip text, at_time timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare g public.intro_business_grants; result uuid;
begin
  if public.is_beezio_admin() is not true or auth.uid() is null then
    raise exception 'Administrator required.' using errcode='42501'; end if;
  select * into g from public.intro_business_grants where id=gid for update;
  if not found or g.confirmed_at is null or at_time is null or g.ends_at<=at_time or g.starts_at<at_time
    or not public.intro_verified_owner(g.business_id,g.owner_id) then raise exception 'Confirmed future introductory grant required.'; end if;
  if p_title is null or length(trim(p_title)) not between 1 and 150 or p_description is null or length(p_description)>1000
    or p_city is null or length(trim(p_city)) not between 1 and 100 or p_state is null or p_state !~ '^[A-Z]{2}$'
    or p_zip is null or p_zip !~ '^[0-9]{5}$' then raise exception 'Reviewed promotion content required.'; end if;
  insert into public.business_promotions(owner_user_id,title,description,city,state,zip,placement,starts_at,ends_at,intro_grant_id)
    values(g.owner_id,trim(p_title),p_description,trim(p_city),p_state,p_zip,case g.placement when 'featured_business' then 'featured' else 'daily_deal' end,g.starts_at,g.ends_at,g.id)
    returning id into result;
  return result;
end $$;
create function public.intro_publish_grant(gid uuid,p_title text,p_description text,p_city text,p_state text,p_zip text)
returns uuid language sql security definer set search_path='' as $$
 select public.intro_publish_grant_at(gid,p_title,p_description,p_city,p_state,p_zip,now())
$$;
revoke all on function public.intro_publish_grant_at(uuid,text,text,text,text,text,timestamptz), public.intro_matches_promotion(public.business_promotions),public.guard_intro_promotion(),
 public.intro_can_read_promotion_at(uuid,timestamptz),public.intro_can_read_promotion(uuid),public.intro_publish_grant(uuid,text,text,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.intro_can_read_promotion(uuid) to anon,authenticated,service_role;
grant execute on function public.intro_publish_grant(uuid,text,text,text,text,text) to authenticated;
commit;
