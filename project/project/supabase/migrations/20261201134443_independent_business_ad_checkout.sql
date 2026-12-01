-- Advertising has its own controls, payment receipts and ledger.
insert into public.business_promotion_rates (placement, price_cents, duration_days, fees_waived)
values ('daily_deal', 200, 1, true), ('featured', 500, 7, true)
on conflict (placement) do update set
  price_cents = excluded.price_cents, duration_days = excluded.duration_days, fees_waived = true;

alter table public.business_promotion_rates add constraint business_ad_fixed_rates check (
  (placement = 'daily_deal' and price_cents = 200 and duration_days = 1) or
  (placement = 'featured' and price_cents = 500 and duration_days = 7)
);
drop policy if exists promotion_rates_admin_update on public.business_promotion_rates;
revoke insert, update, delete on public.business_promotion_rates from public, anon, authenticated;

create table public.business_ad_founder (
  user_id uuid primary key references auth.users(id) on delete cascade
);
insert into public.business_ad_founder (user_id)
select u.id from auth.users u
where lower(u.email) = 'jasonlovingsr@gmail.com' and u.email_confirmed_at is not null
  and exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'admin' and r.is_active);

create table public.business_ad_waiver_history (
  id bigint generated always as identity primary key,
  placement text not null references public.business_promotion_rates(placement),
  actor_id uuid not null,
  fees_waived boolean not null,
  changed_at timestamptz not null default now()
);

create table public.business_ad_checkouts (
  id uuid primary key,
  owner_user_id uuid not null,
  placement text not null references public.business_promotion_rates(placement),
  details jsonb not null,
  windows jsonb not null,
  total_cents integer not null check (total_cents > 0),
  paypal_env text not null check (paypal_env in ('live', 'sandbox')),
  paypal_order_id text unique,
  approval_url text,
  paypal_capture_id text unique,
  capture_started_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now()
);
create index business_ad_checkouts_owner on public.business_ad_checkouts (owner_user_id, created_at desc);

create table public.business_ad_ledger (
  paypal_env text not null check (paypal_env in ('live', 'sandbox')),
  provider_id text not null,
  checkout_id uuid not null references public.business_ad_checkouts(id),
  entry_type text not null check (entry_type in ('capture', 'refund', 'reversal')),
  amount_cents integer not null check (amount_cents > 0),
  paypal_fee_cents integer,
  net_cents integer,
  created_at timestamptz not null default now(),
  primary key (paypal_env, entry_type, provider_id)
);
create index business_ad_ledger_checkout on public.business_ad_ledger (checkout_id);

alter table public.business_ad_founder enable row level security;
alter table public.business_ad_waiver_history enable row level security;
alter table public.business_ad_checkouts enable row level security;
alter table public.business_ad_ledger enable row level security;
revoke all on public.business_ad_founder, public.business_ad_waiver_history, public.business_ad_checkouts,
  public.business_ad_ledger from public, anon, authenticated;
grant select on public.business_ad_founder to service_role;
grant select on public.business_ad_waiver_history, public.business_ad_ledger to service_role;
grant select, insert, update on public.business_ad_checkouts to service_role;

alter table public.business_promotions add column ad_checkout_id uuid references public.business_ad_checkouts(id);
create unique index business_promotions_ad_window on public.business_promotions (ad_checkout_id, starts_at)
  where ad_checkout_id is not null;
alter policy promotion_free_insert on public.business_promotions with check (
  ad_checkout_id is null and owner_user_id = (select auth.uid()) and not cancelled and ends_at > now()
  and exists (select 1 from public.user_roles r where r.user_id = (select auth.uid()) and r.is_active
    and r.role in ('seller', 'admin'))
  and exists (select 1 from public.business_promotion_rates r where r.placement = business_promotions.placement
    and r.fees_waived)
);
revoke update on public.business_promotions from public, anon, authenticated;
grant update (cancelled) on public.business_promotions to authenticated;
grant select, insert, update on public.business_promotions to service_role;

create function public.set_business_ad_waiver(p_actor uuid, p_placement text, p_waived boolean, p_authorized boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.business_ad_founder where user_id = p_actor)
    or not exists (select 1 from public.user_roles where user_id = p_actor and role = 'admin' and is_active)
    or not exists (select 1 from auth.users where id = p_actor and email_confirmed_at is not null) then
    raise exception 'Only the verified founder can change advertising waivers' using errcode = '42501';
  end if;
  if p_waived is null or (not p_waived and p_authorized is distinct from true) then
    raise exception 'Explicit founder authorization is required to activate advertising charges';
  end if;
  if not exists (select 1 from public.business_promotion_rates where placement = p_placement) then
    raise exception 'Unknown advertising placement';
  end if;
  update public.business_promotion_rates set fees_waived = p_waived
    where placement = p_placement and fees_waived is distinct from p_waived;
  if found then
    insert into public.business_ad_waiver_history (placement, actor_id, fees_waived)
    values (p_placement, p_actor, p_waived);
  end if;
  return p_waived;
end;
$$;

create function public.authorize_business_ad_capture(p_checkout uuid, p_owner uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  checkout public.business_ad_checkouts;
  rate public.business_promotion_rates;
begin
  select * into checkout from public.business_ad_checkouts where id = p_checkout and owner_user_id = p_owner for update;
  if not found or checkout.paypal_order_id is null or checkout.paypal_capture_id is not null
      or checkout.expires_at <= now() then
    return false;
  end if;
  select * into rate from public.business_promotion_rates where placement = checkout.placement for share;
  if rate.fees_waived then return false; end if;
  update public.business_ad_checkouts set capture_started_at = coalesce(capture_started_at, now()) where id = p_checkout;
  return true;
end;
$$;

create function public.record_business_ad_capture(
  p_checkout uuid, p_order text, p_capture text, p_gross integer, p_fee integer, p_net integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  checkout public.business_ad_checkouts;
  window_item jsonb;
begin
  select * into strict checkout from public.business_ad_checkouts where id = p_checkout for update;
  if checkout.paypal_order_id is distinct from p_order or checkout.total_cents is distinct from p_gross
    or checkout.capture_started_at is null or nullif(p_capture, '') is null
    or (checkout.paypal_capture_id is not null and checkout.paypal_capture_id <> p_capture) then
    raise exception 'PayPal capture does not match the advertising checkout';
  end if;
  insert into public.business_ad_ledger as ledger
    (paypal_env, provider_id, checkout_id, entry_type, amount_cents, paypal_fee_cents, net_cents)
  values (checkout.paypal_env, p_capture, checkout.id, 'capture', p_gross, p_fee, p_net)
  on conflict (paypal_env, entry_type, provider_id) do update
  set paypal_fee_cents = coalesce(excluded.paypal_fee_cents, ledger.paypal_fee_cents),
      net_cents = coalesce(excluded.net_cents, ledger.net_cents)
  where ledger.checkout_id = excluded.checkout_id;
  if not found then raise exception 'Capture is already linked to another advertising checkout'; end if;
  if checkout.paypal_capture_id is not null then return; end if;
  update public.business_ad_checkouts set paypal_capture_id = p_capture where id = checkout.id;

  for window_item in select value from jsonb_array_elements(checkout.windows) loop
    insert into public.business_promotions (
      owner_user_id, placement, product_id, title, description, city, state, zip, image_url, starts_at, ends_at,
      ad_checkout_id
    ) values (
      checkout.owner_user_id, checkout.placement,
      (select p.id from public.products p where p.id = (checkout.details->>'product_id')::uuid
        and p.is_active and (p.seller_id = checkout.owner_user_id or exists (
          select 1 from public.profiles s where s.id = p.seller_id and s.user_id = checkout.owner_user_id
        )) for share of p),
      checkout.details->>'title', checkout.details->>'description', checkout.details->>'city',
      checkout.details->>'state', checkout.details->>'zip', checkout.details->>'image_url',
      (window_item->>'starts_at')::timestamptz, (window_item->>'ends_at')::timestamptz, checkout.id
    );
  end loop;
end;
$$;

create function public.record_business_ad_reversal(
  p_checkout uuid, p_capture text, p_provider_id text, p_type text, p_gross integer, p_fee integer, p_net integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  checkout public.business_ad_checkouts;
  refunded bigint;
  amount integer;
begin
  select * into strict checkout from public.business_ad_checkouts where id = p_checkout for update;
  if checkout.paypal_capture_id is distinct from p_capture or p_capture is null
    or p_type not in ('refund', 'reversal') or p_gross <= 0 then
    raise exception 'PayPal adjustment does not match the advertising checkout';
  end if;
  select coalesce(sum(amount_cents), 0) into refunded from public.business_ad_ledger
    where checkout_id = p_checkout and entry_type in ('refund', 'reversal');
  amount := least(p_gross, checkout.total_cents - refunded);
  if amount > 0 then
    insert into public.business_ad_ledger (paypal_env, provider_id, checkout_id, entry_type, amount_cents, paypal_fee_cents, net_cents)
    values (checkout.paypal_env, p_provider_id, p_checkout, p_type, amount, p_fee, p_net)
    on conflict (paypal_env, entry_type, provider_id) do nothing;
    if found then refunded := refunded + amount; end if;
  end if;
  if refunded >= checkout.total_cents then
    update public.business_promotions set cancelled = true where ad_checkout_id = p_checkout;
  end if;
end;
$$;

revoke all on function public.set_business_ad_waiver(uuid, text, boolean, boolean),
  public.authorize_business_ad_capture(uuid, uuid),
  public.record_business_ad_capture(uuid, text, text, integer, integer, integer),
  public.record_business_ad_reversal(uuid, text, text, text, integer, integer, integer)
from public, anon, authenticated;
grant execute on function public.set_business_ad_waiver(uuid, text, boolean, boolean),
  public.authorize_business_ad_capture(uuid, uuid),
  public.record_business_ad_capture(uuid, text, text, integer, integer, integer),
  public.record_business_ad_reversal(uuid, text, text, text, integer, integer, integer)
to service_role;
