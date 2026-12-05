begin;

-- Current published placements remain intact; the new requirement follows placements
-- created after this migration and does not create a second subscription/charge.
alter table public.business_promotions
  add column directory_powerhouse_required boolean not null default false;
alter table public.town_homepage_media
  add column directory_powerhouse_required boolean not null default false;
alter table public.business_ad_checkouts
  add column directory_legacy_featured_capture boolean not null default false;
alter table public.recurring_ads
  add column directory_legacy_featured_subscription boolean not null default false;
update public.business_ad_checkouts set directory_legacy_featured_capture = true
  where placement = 'featured' and capture_started_at is not null;
update public.recurring_ads set directory_legacy_featured_subscription = true
  where paypal_subscription_id is not null;

-- New Featured placements are a tier benefit. Stop a new standalone charge, but
-- do not block reconciliation/settlement of captures already in flight.
create function public.guard_directory_featured_checkout() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.placement = 'featured' then
      raise exception 'Featured placement is included with active Growth or Dominance, not sold separately.' using errcode = '42501';
    end if;
    new.directory_legacy_featured_capture := false;
  elsif new.placement = 'featured' and
    (old.placement <> 'featured' or
      (old.capture_started_at is null and new.capture_started_at is not null)) then
    raise exception 'Standalone Featured payments are no longer available.' using errcode = '42501';
  elsif new.directory_legacy_featured_capture is distinct from old.directory_legacy_featured_capture then
    raise exception 'Legacy Featured payment status is locked.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger directory_featured_checkout_guard before insert or update of placement, capture_started_at, directory_legacy_featured_capture
  on public.business_ad_checkouts for each row execute function public.guard_directory_featured_checkout();

create function public.guard_directory_recurring_featured() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    raise exception 'New recurring Featured purchases are not available. Use your directory membership.' using errcode = '42501';
  end if;
  if new.directory_legacy_featured_subscription is distinct from old.directory_legacy_featured_subscription then
    raise exception 'Legacy Featured subscription status is locked.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger directory_recurring_featured_guard before insert or update of directory_legacy_featured_subscription on public.recurring_ads
  for each row execute function public.guard_directory_recurring_featured();

create function public.guard_directory_featured_promotion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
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
create trigger directory_featured_promotion_guard before insert or update of placement, owner_user_id, directory_powerhouse_required
  on public.business_promotions for each row execute function public.guard_directory_featured_promotion();

-- Keep the current town photo and legacy hero configuration. New hero selections
-- require a qualifying owner, and publication drops back to the photo on lapse.
create function public.guard_directory_town_featured() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.featured_business_owner_id is not distinct from old.featured_business_owner_id then
      new.directory_powerhouse_required := old.directory_powerhouse_required;
      return new;
    end if;
  end if;
  new.directory_powerhouse_required := new.featured_business_owner_id is not null;
  if new.directory_powerhouse_required and public.has_directory_powerhouse(new.featured_business_owner_id) is not true then
    raise exception 'Top of Town requires an approved claim and active Growth or Dominance membership.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger directory_town_featured_guard before insert or update of featured_business_owner_id, directory_powerhouse_required
  on public.town_homepage_media for each row execute function public.guard_directory_town_featured();

create function public.my_directory_powerhouse_rights() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_directory_powerhouse((select auth.uid()));
$$;

-- Views execute referenced functions with the requesting role. Narrow security-definer
-- helpers expose known public placement eligibility, not arbitrary account memberships.
create function public.directory_can_read_featured_promotion(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_promotions p where p.id = p_id
    and not p.cancelled and p.starts_at <= now() and p.ends_at > now()
    and public.has_directory_powerhouse(p.owner_user_id));
$$;
create function public.public_directory_featured_town_owner(p_state text, p_city_key text) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when not m.directory_powerhouse_required or public.has_directory_powerhouse(m.featured_business_owner_id)
    then m.featured_business_owner_id else null end
  from public.town_homepage_media m where m.state = p_state and m.city_key = p_city_key;
$$;

-- User-facing activity reads this view, not private claim or billing records.
-- A legacy paid or free Featured listing retains its originally scheduled window.
create view public.public_directory_promotions with (security_barrier = true) as
  select p.id, p.owner_user_id, p.product_id, p.title, p.description, p.city, p.state, p.zip,
    p.placement, p.starts_at, p.ends_at, p.image_url, p.cancelled, p.beezio_exclusive,
    case when p.placement = 'daily_deal' then public.directory_can_read_featured_promotion(p.id) else false end
      as directory_spotlight_eligible
  from public.business_promotions p
  where not p.cancelled and p.starts_at <= now() and p.ends_at > now()
    and (not p.directory_powerhouse_required or public.directory_can_read_featured_promotion(p.id));

create view public.public_directory_town_homepage_media with (security_barrier = true) as
  select m.state, m.city_key, m.photo_url, m.photo_alt,
    public.public_directory_featured_town_owner(m.state, m.city_key) as featured_business_owner_id
  from public.town_homepage_media m;

create policy directory_powerhouse_promotion_public_read on public.business_promotions
  as restrictive for select to anon, authenticated
  using (not directory_powerhouse_required or owner_user_id = (select auth.uid())
    or public.directory_can_read_featured_promotion(id));

revoke all on function public.guard_directory_featured_checkout(), public.guard_directory_recurring_featured(),
  public.guard_directory_featured_promotion(), public.guard_directory_town_featured(),
  public.my_directory_powerhouse_rights(), public.directory_can_read_featured_promotion(uuid),
  public.public_directory_featured_town_owner(text, text) from public, anon, authenticated;
grant execute on function public.my_directory_powerhouse_rights() to authenticated;
grant execute on function public.directory_can_read_featured_promotion(uuid),
  public.public_directory_featured_town_owner(text, text) to anon, authenticated, service_role;
revoke all on public.public_directory_promotions, public.public_directory_town_homepage_media from public, anon, authenticated;
grant select on public.public_directory_promotions, public.public_directory_town_homepage_media to anon, authenticated, service_role;

-- Included Featured scheduling does not depend on the legacy waiver switch.
alter policy promotion_free_insert on public.business_promotions with check (
  ad_checkout_id is null and owner_user_id = (select auth.uid()) and not cancelled and ends_at > now()
  and exists (select 1 from public.user_roles r where r.user_id = (select auth.uid()) and r.is_active
    and r.role in ('seller', 'admin'))
  and (placement = 'featured' or exists (select 1 from public.business_promotion_rates r
    where r.placement = business_promotions.placement and r.fees_waived))
);

commit;
