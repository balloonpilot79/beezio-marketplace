-- Review-only manual administration prototype. No placement publishing,
-- checkout, global waiver, existing entitlement, or classified trigger changes.
begin;
create table public.intro_business_enrollments (
  business_id uuid primary key references public.directory_crm_businesses(id),
  owner_id uuid not null references auth.users(id),
  opted_in_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references auth.users(id),
  check ((approved_at is null) = (approved_by is null))
);
create table public.intro_business_grants (
  business_id uuid not null references public.intro_business_enrollments(business_id),
  owner_id uuid not null references auth.users(id),
  calendar_month date not null check (calendar_month in ('2027-01-01','2027-02-01','2027-03-01')),
  placement text not null check (placement in ('daily_deal','featured_business')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  requested_at timestamptz not null,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id),
  primary key (business_id, calendar_month, placement),
  check (ends_at = starts_at + case placement when 'daily_deal' then interval '24 hours' else interval '168 hours' end),
  check (starts_at >= '2027-01-01 06:00:00+00'::timestamptz and ends_at <= '2027-04-01 05:00:00+00'::timestamptz),
  check ((confirmed_at is null) = (confirmed_by is null))
);
alter table public.intro_business_enrollments enable row level security;
alter table public.intro_business_grants enable row level security;
revoke all on public.intro_business_enrollments, public.intro_business_grants from public, anon, authenticated, service_role;
grant select on public.intro_business_enrollments, public.intro_business_grants to authenticated;
create policy intro_enrollment_read on public.intro_business_enrollments for select to authenticated
  using (owner_id=auth.uid() or public.is_beezio_admin());
create policy intro_grant_read on public.intro_business_grants for select to authenticated
  using (owner_id=auth.uid() or public.is_beezio_admin());

-- One verified business identity, not a self-reported account or a client flag.
create function public.intro_verified_owner(bid uuid, oid uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.directory_business_claims c
      join public.directory_crm_businesses b on b.id=c.business_id
      join public.profiles p on p.id=b.owner_profile_id
      join auth.users u on u.id=c.claimant_id
    where b.id=bid and c.claimant_id=oid and c.status='approved'
      and (p.user_id=oid or p.id=oid)
      and u.email_confirmed_at is not null
      and exists(select 1 from public.user_roles r where r.user_id=oid and r.role='seller' and r.is_active)
  )
$$;
create function public.intro_business_opt_in(bid uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.intro_verified_owner(bid,auth.uid()) then
    raise exception 'Approved ownership and verified seller access required.' using errcode='42501';
  end if;
  insert into public.intro_business_enrollments(business_id,owner_id)
    values(bid,auth.uid()) on conflict (business_id) do nothing;
  if not exists(select 1 from public.intro_business_enrollments e where e.business_id=bid and e.owner_id=auth.uid()) then
    raise exception 'Business enrollment belongs to another verified owner; admin review required.' using errcode='42501';
  end if;
end $$;

create function public.intro_business_approve(bid uuid)
returns void language plpgsql security definer set search_path='' as $$
declare e public.intro_business_enrollments;
begin
  if auth.uid() is null or public.is_beezio_admin() is not true then
    raise exception 'Admin approval required.' using errcode='42501'; end if;
  select * into e from public.intro_business_enrollments where business_id=bid for update;
  if not found or not public.intro_verified_owner(bid,e.owner_id) then
    raise exception 'Verified merchant opt-in required.' using errcode='42501';
  end if;
  update public.intro_business_enrollments set approved_at=coalesce(approved_at,now()), approved_by=coalesce(approved_by,auth.uid())
    where business_id=bid;
end $$;

-- Internal time argument exists for deterministic regression tests only. Never
-- granted to callers. Public wrapper fixes identity and time to the server.
create function public.intro_request_grant_at(bid uuid, oid uuid, kind text, starts timestamptz, at_time timestamptz)
returns date language plpgsql security definer set search_path='' as $$
declare e public.intro_business_enrollments; m date; finish timestamptz;
begin
  if kind is null or kind not in ('daily_deal','featured_business') or starts is null or at_time is null
    or at_time < '2027-01-01 06:00:00+00'::timestamptz or at_time >= '2027-04-01 05:00:00+00'::timestamptz
    or starts<at_time then raise exception 'Requested window is not eligible.'; end if;
  m:=date_trunc('month',at_time at time zone 'America/Chicago')::date;
  finish:=starts+case kind when 'daily_deal' then interval '24 hours' else interval '168 hours' end;
  if date_trunc('month',starts at time zone 'America/Chicago')::date<>m or finish > '2027-04-01 05:00:00+00'::timestamptz
    then raise exception 'Placement must start in the current Central calendar month and finish by campaign end.'; end if;
  select * into e from public.intro_business_enrollments where business_id=bid for update;
  if not found or e.owner_id is distinct from oid or e.approved_at is null or not public.intro_verified_owner(bid,oid) then
    raise exception 'Approved verified business opt-in required.' using errcode='42501'; end if;
  insert into public.intro_business_grants(business_id,owner_id,calendar_month,placement,starts_at,ends_at,requested_at)
    values(bid,oid,m,kind,starts,finish,at_time)
    on conflict (business_id,calendar_month,placement) do nothing;
  if not found then raise exception 'Monthly placement allowance is already reserved.' using errcode='23505'; end if;
  return m;
end $$;
create function public.intro_request_grant(bid uuid, kind text, starts timestamptz)
returns date language sql security definer set search_path='' as $$
 select public.intro_request_grant_at(bid,auth.uid(),kind,starts,now())
$$;

-- Manual slot confirmation requires explicit verified admin approval, not a
-- merchant-supplied availability flag. Confirming does NOT publish an ad.
create function public.intro_confirm_grant_at(bid uuid, month_start date, kind text, actor uuid, at_time timestamptz, available boolean)
returns void language plpgsql security definer set search_path='' as $$
declare g public.intro_business_grants;
begin
  if actor is null or not exists(select 1 from public.user_roles r where r.user_id=actor and r.role='admin' and r.is_active)
    or available is not true then raise exception 'Admin-confirmed available space required.' using errcode='42501'; end if;
  select * into g from public.intro_business_grants where business_id=bid and calendar_month=month_start and placement=kind for update;
  if not found or g.confirmed_at is not null or at_time is null or at_time<g.requested_at or at_time>g.starts_at
    or date_trunc('month',at_time at time zone 'America/Chicago')::date<>g.calendar_month
    or not public.intro_verified_owner(bid,g.owner_id)
    or not exists(select 1 from public.intro_business_enrollments e where e.business_id=bid and e.owner_id=g.owner_id and e.approved_at is not null)
    then raise exception 'Grant is unavailable, expired, already confirmed or no longer verified.'; end if;
  update public.intro_business_grants set confirmed_at=at_time,confirmed_by=actor
    where business_id=bid and calendar_month=month_start and placement=kind;
end $$;
create function public.intro_confirm_grant(bid uuid, month_start date, kind text, available boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if public.is_beezio_admin() is not true then raise exception 'Admin approval required.' using errcode='42501'; end if;
  perform public.intro_confirm_grant_at(bid,month_start,kind,auth.uid(),now(),available);
end $$;

-- Eligibility for a manual preview only; it does not authorize inventory writes.
create function public.intro_listing_capacity_at(bid uuid, oid uuid, at_time timestamptz)
returns integer language sql stable security definer set search_path='' as $$
 select case when at_time >= '2027-01-01 06:00:00+00'::timestamptz and at_time < '2027-04-01 05:00:00+00'::timestamptz
   and public.intro_verified_owner(bid,oid)
   and exists(select 1 from public.intro_business_enrollments e where e.business_id=bid and e.owner_id=oid and e.approved_at is not null)
   then 25 else 5 end
$$;
create function public.intro_listing_capacity(bid uuid)
returns integer language sql stable security definer set search_path='' as $$
 select public.intro_listing_capacity_at(bid,auth.uid(),now())
$$;
revoke all on function public.intro_verified_owner(uuid,uuid), public.intro_request_grant_at(uuid,uuid,text,timestamptz,timestamptz),
 public.intro_confirm_grant_at(uuid,date,text,uuid,timestamptz,boolean), public.intro_listing_capacity_at(uuid,uuid,timestamptz),
 public.intro_business_opt_in(uuid), public.intro_business_approve(uuid), public.intro_request_grant(uuid,text,timestamptz),
 public.intro_confirm_grant(uuid,date,text,boolean), public.intro_listing_capacity(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.intro_business_opt_in(uuid), public.intro_business_approve(uuid),
 public.intro_request_grant(uuid,text,timestamptz), public.intro_confirm_grant(uuid,date,text,boolean), public.intro_listing_capacity(uuid)
 to authenticated;
commit;
