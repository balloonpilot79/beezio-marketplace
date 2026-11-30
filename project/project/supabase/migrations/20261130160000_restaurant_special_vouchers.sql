alter table public.products add column restaurant_special boolean not null default false,
  add constraint restaurant_special_requires_local_fulfillment
    check (not restaurant_special or (pickup_mode = 'pickup' and not coalesce(is_digital, false)));

create table public.restaurant_special_orders (
  order_id uuid primary key references public.orders(id) on delete cascade,
  buyer_user_id uuid not null,
  meals jsonb not null check (jsonb_typeof(meals) = 'array')
);

create table public.restaurant_special_vouchers (
  code uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.restaurant_special_orders(order_id) on delete cascade,
  line_number integer not null check (line_number > 0),
  unit_number integer not null check (unit_number > 0),
  title text not null,
  redeemed_at timestamptz,
  unique (order_id, line_number, unit_number)
);

alter table public.restaurant_special_orders enable row level security;
alter table public.restaurant_special_vouchers enable row level security;
revoke all on public.restaurant_special_orders, public.restaurant_special_vouchers from public, anon, authenticated;
grant select, insert on public.restaurant_special_orders to service_role;

create function public.restaurant_special_is_redeemable(p_order public.orders)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    lower(p_order.payment_status::text) in ('paid', 'completed')
    and nullif(p_order.provider_capture_id, '') is not null
    and p_order.paid_at is not null
    and coalesce(p_order.dispute_status::text, 'NONE') = 'NONE'
    and coalesce(lower(p_order.status::text), '') !~ '(refund|cancel|revers|fail|denied)'
    and not exists (
      select 1 from public.disputes d where d.order_id = p_order.id
      and (d.status in ('open', 'investigating', 'awaiting_response') or coalesce(d.refund_amount, 0) > 0)
    ), false);
$$;

create function public.get_restaurant_special_vouchers(p_order_id uuid)
returns table(code uuid, title text, redeemed_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
begin
  select o.* into v_order
  from public.orders o join public.restaurant_special_orders special on special.order_id = o.id
  where o.id = p_order_id and special.buyer_user_id = auth.uid()
  for update of o;

  if not found or not public.restaurant_special_is_redeemable(v_order) then
    return;
  end if;

  if not exists (select 1 from public.restaurant_special_vouchers v where v.order_id = p_order_id) then
    insert into public.restaurant_special_vouchers (order_id, line_number, unit_number, title)
    select s.order_id, meal.line, unit.number, meal.details->>'title'
    from public.restaurant_special_orders s
    cross join lateral jsonb_array_elements(s.meals) with ordinality as meal(details, line)
    cross join lateral generate_series(1, (meal.details->>'quantity')::integer) as unit(number)
    where s.order_id = p_order_id;
  end if;

  return query
  select v.code, v.title, v.redeemed_at
  from public.restaurant_special_vouchers v where v.order_id = p_order_id
  order by v.line_number, v.unit_number;
end;
$$;

create function public.restaurant_special_voucher(p_code uuid, p_redeem boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders%rowtype;
  v_voucher public.restaurant_special_vouchers%rowtype;
  v_redeemed boolean := false;
  v_remaining integer;
begin
  select o.* into v_order
  from public.orders o join public.restaurant_special_vouchers v on v.order_id = o.id
  where v.code = p_code and (o.seller_id = auth.uid() or exists (
    select 1 from public.profiles pr where pr.id = o.seller_id and pr.user_id = auth.uid()
  ))
  for update of o;

  if not found then
    return jsonb_build_object('status', 'unavailable');
  end if;

  select * into strict v_voucher from public.restaurant_special_vouchers where code = p_code;
  if not public.restaurant_special_is_redeemable(v_order) then
    return jsonb_build_object('status', 'unavailable');
  end if;

  if p_redeem and v_voucher.redeemed_at is null then
    update public.restaurant_special_vouchers set redeemed_at = clock_timestamp()
    where code = p_code and redeemed_at is null
    returning redeemed_at into v_voucher.redeemed_at;
    v_redeemed := found;
  end if;

  select count(*) into v_remaining from public.restaurant_special_vouchers
  where order_id = v_order.id and redeemed_at is null;

  if v_redeemed and v_remaining = 0 then
    update public.orders set picked_up_at = v_voucher.redeemed_at where id = v_order.id;
  end if;

  return jsonb_build_object(
    'status', case when v_redeemed then 'redeemed'
      when v_voucher.redeemed_at is not null then 'already_redeemed' else 'ready' end,
    'title', v_voucher.title, 'remaining', v_remaining
  );
end;
$$;

-- Ordinary pickup confirmation cannot bypass the restaurant's per-meal vouchers.
create or replace function public.confirm_vendor_pickup(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.orders o set picked_up_at = coalesce(o.picked_up_at, clock_timestamp())
  where o.id = p_order_id and o.fulfillment_method = 'pickup'
    and o.payment_status::text = 'paid'
    and not exists (select 1 from public.restaurant_special_orders s where s.order_id = o.id)
    and (o.seller_id = auth.uid() or exists (
      select 1 from public.profiles pr where pr.id = o.seller_id and pr.user_id = auth.uid()
    ));
  return found;
end;
$$;

-- All existing payout paths compare these hold dates. Keep a valid timestamp
-- during fulfillment so retries and payment verification can still parse it.
create function public.set_restaurant_special_hold()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_fulfilled_at timestamptz;
  v_hold_until timestamptz;
begin
  select o.picked_up_at into v_fulfilled_at
  from public.restaurant_special_orders s join public.orders o on o.id = s.order_id
  where s.order_id = new.order_id;
  if not found then return new; end if;

  v_hold_until := coalesce(v_fulfilled_at + interval '336 hours', '9999-01-01 00:00:00+00');
  if tg_table_name = 'order_money_ledger' then
    if new.net_amount > 0 then new.hold_until := v_hold_until; end if;
  else
    new.hold_release_at := v_hold_until;
  end if;
  return new;
end;
$$;

create trigger restaurant_aggregate_hold before insert or update of hold_release_at on public.payout_ledger
for each row execute function public.set_restaurant_special_hold();
create trigger restaurant_snapshot_hold before insert or update of hold_release_at on public.payout_snapshots
for each row execute function public.set_restaurant_special_hold();
create trigger restaurant_money_hold before insert or update of hold_until on public.order_money_ledger
for each row execute function public.set_restaurant_special_hold();

create function public.release_restaurant_special_hold_after_fulfillment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.restaurant_special_orders s where s.order_id = new.id) then
    update public.payout_ledger set hold_release_at = new.picked_up_at + interval '336 hours' where order_id = new.id;
    update public.payout_snapshots set hold_release_at = new.picked_up_at + interval '336 hours' where order_id = new.id;
    update public.order_money_ledger set hold_until = new.picked_up_at + interval '336 hours'
    where order_id = new.id and net_amount > 0;
  end if;
  return new;
end;
$$;

create trigger restaurant_special_fulfilled after update of picked_up_at on public.orders
for each row when (old.picked_up_at is null and new.picked_up_at is not null)
execute function public.release_restaurant_special_hold_after_fulfillment();

revoke all on function public.restaurant_special_is_redeemable(public.orders),
  public.set_restaurant_special_hold(), public.release_restaurant_special_hold_after_fulfillment()
  from public, anon, authenticated;
revoke all on function public.get_restaurant_special_vouchers(uuid), public.restaurant_special_voucher(uuid, boolean)
  from public, anon;
grant execute on function public.get_restaurant_special_vouchers(uuid), public.restaurant_special_voucher(uuid, boolean)
  to authenticated;

create table public.restaurant_offer_approvals (
  product_id uuid primary key references public.products(id) on delete cascade,
  approved_details jsonb not null,
  active boolean not null,
  reviewed_at timestamptz not null,
  reviewed_by uuid not null
);
alter table public.restaurant_offer_approvals enable row level security;
revoke all on public.restaurant_offer_approvals from public, anon, authenticated;

create function public.restaurant_offer_details(p_product public.products)
returns jsonb language sql stable set search_path = '' as $$
  select (select jsonb_object_agg(field, to_jsonb(p_product)->field) from unnest(array[
    'seller_id', 'title', 'description', 'restaurant_special', 'pickup_state', 'pickup_zip',
    'seller_ask', 'affiliate_enabled', 'affiliate_payout_amount'
  ]) as keys(field));
$$;

create function public.review_restaurant_offer(p_product_id uuid, p_staff_id uuid, p_approve boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  p public.products%rowtype;
begin
  select * into p from public.products where id = p_product_id and restaurant_special for update;
  if not found then return false; end if;
  insert into public.restaurant_offer_approvals(product_id, approved_details, active, reviewed_at, reviewed_by)
  values (p.id, public.restaurant_offer_details(p), p_approve, clock_timestamp(), p_staff_id)
  on conflict (product_id) do update set approved_details = excluded.approved_details,
    active = excluded.active, reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by;
  update public.products set is_active = p_approve, is_promotable = p_approve and coalesce(p.affiliate_enabled, false),
    status = (jsonb_populate_record(null::public.products, jsonb_build_object('status',
      case when p_approve then 'active' else 'draft' end))).status,
    direct_marketplace_listing = p_approve and not coalesce(p.affiliate_enabled, false)
  where id = p.id;
  return true;
end;
$$;

create function public.restaurant_offers_approved(p_product_ids uuid[])
returns boolean language sql stable security definer set search_path = '' as $$
  select cardinality(p_product_ids) > 0 and not exists (
    select 1 from unnest(p_product_ids) as requested(id)
    where not exists (
      select 1 from public.products p join public.restaurant_offer_approvals a on a.product_id = p.id
      where p.id = requested.id and p.restaurant_special and p.is_active
        and a.active and a.approved_details = public.restaurant_offer_details(p)
    )
  );
$$;

revoke all on function public.restaurant_offer_details(public.products),
  public.review_restaurant_offer(uuid,uuid,boolean), public.restaurant_offers_approved(uuid[])
  from public, anon, authenticated;
grant execute on function public.review_restaurant_offer(uuid,uuid,boolean), public.restaurant_offers_approved(uuid[])
to service_role;
