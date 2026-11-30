alter table public.products add column restaurant_window jsonb;
alter table public.products add constraint restaurant_window_valid check (
  restaurant_window is null or (
    restaurant_special and jsonb_typeof(restaurant_window) = 'object'
    and restaurant_window ?& array['startsAt','endsAt','capacity']
    and coalesce((restaurant_window->>'capacity')::integer between 1 and 1000, false)
    and coalesce(isfinite((restaurant_window->>'startsAt')::timestamptz), false)
    and coalesce(isfinite((restaurant_window->>'endsAt')::timestamptz), false)
    and (restaurant_window->>'endsAt')::timestamptz > (restaurant_window->>'startsAt')::timestamptz
    and (restaurant_window->>'endsAt')::timestamptz - (restaurant_window->>'startsAt')::timestamptz <= interval '24 hours'
  )
);
alter table public.orders add column restaurant_window_reserved boolean not null default false;

create table public.restaurant_window_reservations (
  order_id uuid not null references public.restaurant_special_orders(order_id) on delete cascade,
  product_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  quantity integer not null check (quantity between 1 and 100),
  status text not null default 'held' check (status in ('held','capturing','paid','cancelled')),
  expires_at timestamptz not null,
  primary key (order_id, product_id)
);
create index restaurant_window_reservations_availability
  on public.restaurant_window_reservations(product_id, starts_at, ends_at);

alter table public.restaurant_window_reservations enable row level security;
revoke all on public.restaurant_window_reservations from public, anon, authenticated;
grant select, update on public.restaurant_window_reservations to service_role;

create or replace function public.restaurant_offer_details(p_product public.products)
returns jsonb language sql stable set search_path = '' as $$
  select (select jsonb_object_agg(field, to_jsonb(p_product)->field) from unnest(array[
    'seller_id', 'title', 'description', 'restaurant_special', 'pickup_state', 'pickup_zip',
    'seller_ask', 'affiliate_enabled', 'affiliate_payout_amount'
  ]) as keys(field)) ||
  case when p_product.restaurant_window is null then '{}'::jsonb
    else jsonb_build_object('restaurant_window', p_product.restaurant_window) end;
$$;

create function public.guard_booked_restaurant_window()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.restaurant_window_reservations r where r.product_id = old.id
      and r.ends_at > clock_timestamp()
      and (r.status in ('capturing','paid') or (r.status = 'held' and r.expires_at > clock_timestamp()))
  ) then raise exception 'An upcoming redemption window already has reservations. Publish the next window as a new special.'; end if;
  return new;
end;
$$;
create trigger booked_restaurant_window before update of restaurant_window on public.products
for each row when (old.restaurant_window is distinct from new.restaurant_window)
execute function public.guard_booked_restaurant_window();

create function public.restaurant_window_remaining(p_product_id uuid, p_window jsonb)
returns integer language sql stable security definer set search_path = '' as $$
  select greatest(0, (p_window->>'capacity')::integer - coalesce(sum(r.quantity), 0)::integer)
  from public.restaurant_window_reservations r
  where r.product_id = p_product_id and r.starts_at = (p_window->>'startsAt')::timestamptz
    and r.ends_at = (p_window->>'endsAt')::timestamptz
    and (r.status in ('capturing','paid') or (r.status = 'held' and r.expires_at > now()));
$$;

create function public.reserve_restaurant_window(p_order_id uuid, p_buyer uuid, p_meals jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_product public.products%rowtype;
  v_product_ids uuid[];
  v_meal record;
  v_start timestamptz;
  v_end timestamptz;
  v_order_window tstzrange;
begin
  if jsonb_typeof(p_meals) <> 'array' or jsonb_array_length(p_meals) = 0 then return false; end if;
  select array_agg(distinct (meal->>'productId')::uuid) into v_product_ids from jsonb_array_elements(p_meals) meal;
  perform 1 from public.products where id = any(v_product_ids) order by id for update;
  if not public.restaurant_offers_approved(v_product_ids) then return false; end if;

  for v_meal in select (meal->>'productId')::uuid as id, sum((meal->>'quantity')::integer) as qty
    from jsonb_array_elements(p_meals) meal group by 1
  loop
    select * into strict v_product from public.products where id = v_meal.id;
    if v_product.restaurant_window is null or v_meal.qty not between 1 and 100 then return false; end if;
    v_start := (v_product.restaurant_window->>'startsAt')::timestamptz;
    v_end := (v_product.restaurant_window->>'endsAt')::timestamptz;
    if v_end <= clock_timestamp() or v_start >= v_end or
      v_meal.qty > public.restaurant_window_remaining(v_product.id, v_product.restaurant_window) then return false; end if;
    if v_order_window is not null and v_order_window <> tstzrange(v_start, v_end) then return false; end if;
    v_order_window := tstzrange(v_start, v_end);
  end loop;

  insert into public.restaurant_special_orders(order_id,buyer_user_id,meals)
  values (p_order_id,p_buyer,p_meals);
  insert into public.restaurant_window_reservations(order_id,product_id,starts_at,ends_at,quantity,expires_at)
  select p_order_id, p.id, lower(v_order_window), upper(v_order_window),
    sum((meal->>'quantity')::integer), least(clock_timestamp() + interval '20 minutes',upper(v_order_window))
  from jsonb_array_elements(p_meals) meal join public.products p on p.id = (meal->>'productId')::uuid
  group by p.id;
  update public.orders set restaurant_window_reserved = true where id = p_order_id;
  return true;
end;
$$;

create function public.begin_restaurant_window_capture(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.products p join public.restaurant_window_reservations r on r.product_id = p.id
  where r.order_id = p_order_id order by p.id for update of p;
  if not found or exists (select 1 from public.restaurant_window_reservations r where r.order_id = p_order_id
    and not (r.status in ('capturing','paid') or (r.status = 'held' and r.expires_at > clock_timestamp()))) then return false; end if;
  update public.restaurant_window_reservations set status = 'capturing' where order_id = p_order_id and status = 'held';
  return true;
end;
$$;

create function public.record_restaurant_window_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.restaurant_window_reservations r where r.order_id = new.id
    and r.status not in ('capturing','paid')) then raise exception 'Restaurant order has no valid capacity reservation'; end if;
  update public.restaurant_window_reservations set status = 'paid' where order_id = new.id and status = 'capturing';
  return new;
end;
$$;
create trigger restaurant_window_payment after update of payment_status on public.orders
for each row when (new.restaurant_window_reserved and lower(new.payment_status::text) in ('paid','completed')
  and nullif(new.provider_capture_id,'') is not null)
execute function public.record_restaurant_window_payment();

create function public.browse_restaurant_specials(p_zip text default '')
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(special)), '[]'::jsonb) from (
    select p.id,p.title,p.price,to_jsonb(p.images) as images,p.pickup_zip,
      p.restaurant_window->>'startsAt' as starts_at,p.restaurant_window->>'endsAt' as ends_at,
      public.restaurant_window_remaining(p.id,p.restaurant_window) as remaining
    from public.products p join public.restaurant_offer_approvals a on a.product_id=p.id
    where a.active and p.is_active and p.restaurant_special and a.approved_details=public.restaurant_offer_details(p)
      and p.restaurant_window is not null and (p.restaurant_window->>'endsAt')::timestamptz > now()
      and (p_zip='' or p.pickup_zip=p_zip)
      and public.restaurant_window_remaining(p.id,p.restaurant_window) > 0
    order by (p.restaurant_window->>'startsAt')::timestamptz,p.title limit 100
  ) special;
$$;

create function public.get_restaurant_special_availability(p_product_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('remaining', case when (p.restaurant_window->>'endsAt')::timestamptz <= now()
    then 0 else public.restaurant_window_remaining(p.id,p.restaurant_window) end)
  from public.products p join public.restaurant_offer_approvals a on a.product_id=p.id
  where p.id=p_product_id and p.is_active and p.restaurant_special and p.restaurant_window is not null and a.active
    and a.approved_details=public.restaurant_offer_details(p);
$$;

revoke all on function public.guard_booked_restaurant_window(), public.restaurant_window_remaining(uuid,jsonb),
  public.reserve_restaurant_window(uuid,uuid,jsonb), public.begin_restaurant_window_capture(uuid),
  public.record_restaurant_window_payment(), public.browse_restaurant_specials(text), public.get_restaurant_special_availability(uuid)
  from public, anon, authenticated;
grant execute on function public.reserve_restaurant_window(uuid,uuid,jsonb), public.begin_restaurant_window_capture(uuid)
  to service_role;
grant execute on function public.browse_restaurant_specials(text), public.get_restaurant_special_availability(uuid) to anon,authenticated;

create or replace function public.restaurant_special_voucher(p_code uuid, p_redeem boolean default false)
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

  if v_voucher.redeemed_at is null then
    if exists (select 1 from public.restaurant_window_reservations r where r.order_id = v_order.id
      and r.starts_at > clock_timestamp()) then
      return jsonb_build_object('status','too_early','title',v_voucher.title);
    end if;
    if exists (select 1 from public.restaurant_window_reservations r where r.order_id = v_order.id
      and r.ends_at <= clock_timestamp()) then
      return jsonb_build_object('status','window_ended','title',v_voucher.title);
    end if;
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
