-- New business-plan accounts use their paid inventory entitlements. Existing
-- directory subscriptions, manual inventory, and moderation stay authoritative
-- for legacy accounts and listings published before an account opted in.
begin;

create function public.b2b_classified_active_plan(owner uuid, listing_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_entitlements e
    where e.owner_user_id = owner
      and e.status = 'active' and e.period_end > now()
      and ((listing_kind = 'property' and e.plan_slug in ('re_agent', 're_brokerage'))
        or (listing_kind = 'vehicle' and e.plan_slug in ('auto_independent', 'auto_franchise')))
  )
$$;

create function public.guard_b2b_classified_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  joined_at timestamptz;
  allowed_count integer;
  used_count bigint;
  excluding_id uuid;
begin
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
    where l.owner_id = new.owner_id and l.kind = new.kind and l.id is distinct from excluding_id
      and l.availability in ('available','pending') and l.moderation <> 'rejected'
      and coalesce(l.expires_at, 'infinity'::timestamptz) > now();
  if used_count >= allowed_count then
    raise exception 'Your business plan has reached its active inventory limit (%).', allowed_count using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger beezio_guard_b2b_classified_capacity before insert or update
  on public.classified_listings for each row execute function public.guard_b2b_classified_capacity();

create or replace function public.classified_public(l public.classified_listings) returns boolean
language sql stable security definer set search_path = '' as $$
  select l.moderation = 'approved' and l.availability in ('available','pending','sold') and l.expires_at > now()
    and exists (select 1 from public.classified_verifications v
      where (v.owner_id,v.kind) = (l.owner_id,l.kind) and v.status = 'verified')
    and (not exists (select 1 from public.b2b_businesses b where b.owner_user_id=l.owner_id and b.created_at <= l.created_at)
      or public.b2b_classified_active_plan(l.owner_id,l.kind))
$$;

create or replace function public.classified_inventory_available(listing_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() is not null and listing_kind in ('property','vehicle')
    and public.classified_is_role(array['seller','admin'])
    and (case
      when exists (select 1 from public.b2b_businesses b where b.owner_user_id=auth.uid())
      then public.b2b_classified_active_plan(auth.uid(), listing_kind)
      else public.has_directory_powerhouse(auth.uid()) end)
    and exists (select 1 from public.classified_verifications v
      where v.owner_id=auth.uid() and v.kind=listing_kind and v.status='verified'), false)
$$;
revoke all on function public.b2b_classified_active_plan(uuid,text), public.guard_b2b_classified_capacity()
  from public, anon, authenticated, service_role;
commit;
