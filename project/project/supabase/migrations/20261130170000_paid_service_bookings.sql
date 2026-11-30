alter table public.products add column service_details jsonb;
alter table public.orders drop constraint if exists orders_fulfillment_method_check;
alter table public.orders add constraint orders_fulfillment_method_check
  check (fulfillment_method in ('shipping', 'pickup', 'service'));

create table public.service_provider_approvals (
  seller_id uuid primary key,
  approved_at timestamptz not null default now(),
  approved_by uuid not null
);

create table public.service_offer_approvals (
  product_id uuid primary key references public.products(id) on delete cascade,
  approved_details jsonb not null,
  active boolean not null,
  reviewed_at timestamptz not null,
  reviewed_by uuid not null
);

create table public.service_slots (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  active boolean not null default true,
  check (ends_at > starts_at),
  unique(seller_id, starts_at)
);
create index service_slots_upcoming on public.service_slots(seller_id, starts_at) where active;

create table public.service_bookings (
  order_id uuid primary key references public.orders(id) on delete cascade,
  product_id uuid not null,
  seller_id uuid not null,
  buyer_user_id uuid not null,
  slot_id uuid not null references public.service_slots(id),
  service_address jsonb not null,
  offer_snapshot jsonb not null,
  status text not null default 'held' check (
    status in ('held','capturing','scheduled','awaiting_customer','review','completed','cancelled')
  ),
  expires_at timestamptz not null default (now() + interval '20 minutes'),
  before_photo jsonb,
  after_photo jsonb,
  change_proposal jsonb,
  issue text,
  history jsonb not null default '[]'::jsonb,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index service_bookings_seller on public.service_bookings(seller_id, slot_id);
create index service_bookings_buyer on public.service_bookings(buyer_user_id, created_at desc);

alter table public.service_provider_approvals enable row level security;
alter table public.service_offer_approvals enable row level security;
alter table public.service_slots enable row level security;
alter table public.service_bookings enable row level security;
revoke all on public.service_provider_approvals, public.service_offer_approvals, public.service_slots, public.service_bookings from public, anon, authenticated;
grant select, insert, update on public.service_provider_approvals, public.service_offer_approvals, public.service_slots, public.service_bookings to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('service-booking-photos', 'service-booking-photos', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function public.review_service_offer(p_product_id uuid, p_staff_id uuid, p_details jsonb, p_approve boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  p public.products%rowtype;
begin
  select * into p from public.products where id = p_product_id and service_details = p_details for update;
  if not found then return false; end if;
  if p_approve then
    insert into public.service_provider_approvals(seller_id, approved_by) values (p.seller_id, p_staff_id)
    on conflict (seller_id) do nothing;
  end if;
  insert into public.service_offer_approvals(product_id, approved_details, active, reviewed_at, reviewed_by)
  values (p_product_id, p_details, p_approve, clock_timestamp(), p_staff_id)
  on conflict (product_id) do update set approved_details = excluded.approved_details,
    active = excluded.active, reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by;
  update public.products set is_active = p_approve, is_promotable = p_approve and coalesce(p.affiliate_enabled, false),
    status = (jsonb_populate_record(null::public.products,
      jsonb_build_object('status', case when p_approve then 'active' else 'draft' end))).status,
    direct_marketplace_listing = p_approve and not coalesce(p.affiliate_enabled, false)
  where id = p_product_id;
  return true;
end;
$$;
revoke all on function public.review_service_offer(uuid,uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.review_service_offer(uuid,uuid,jsonb,boolean) to service_role;

create function public.available_service_provider_slots(p_seller_id uuid)
returns table(id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.starts_at, s.ends_at
  from public.service_slots s
  where s.seller_id = p_seller_id and s.active and s.starts_at > now()
    and not exists (
      select 1 from public.service_bookings b
      join public.service_slots booked on booked.id = b.slot_id
      join public.orders o on o.id = b.order_id
      where b.seller_id = s.seller_id and tstzrange(s.starts_at, s.ends_at) && tstzrange(booked.starts_at, booked.ends_at)
        and (b.status = 'capturing' or (b.status = 'held' and b.expires_at > now())
          or (b.status in ('scheduled','awaiting_customer','review','completed')
            and coalesce(lower(o.payment_status::text), '') <> 'refunded'
            and coalesce(lower(o.status::text), '') !~ '(cancel|refund|revers)'))
    )
  order by s.starts_at limit 100;
$$;
revoke all on function public.available_service_provider_slots(uuid) from public, anon, authenticated;
grant execute on function public.available_service_provider_slots(uuid) to service_role;

create function public.available_service_slots(p_product_id uuid)
returns table(id uuid, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.starts_at, s.ends_at
  from public.products p
  join public.service_offer_approvals a on a.product_id = p.id
    and a.active and a.approved_details = p.service_details
  cross join lateral public.available_service_provider_slots(p.seller_id) s
  where p.id = p_product_id and p.service_details is not null
    and p.is_active and p.status::text in ('active','store_only')
  order by s.starts_at;
$$;

create function public.reserve_service_booking(
  p_order_id uuid, p_product_id uuid, p_slot_id uuid, p_buyer_user_id uuid,
  p_address jsonb, p_offer jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_seller uuid;
begin
  select seller_id into v_seller from public.products where id = p_product_id
    and service_details = (p_offer - 'title' - 'sellerCents') for share;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_seller::text, 683));
  perform 1 from public.service_slots
    where id = p_slot_id and seller_id = v_seller and active and starts_at > clock_timestamp()
    for update;
  if not found or not exists (select 1 from public.available_service_slots(p_product_id) s where s.id = p_slot_id) then
    return false;
  end if;
  insert into public.service_bookings(order_id, product_id, seller_id, buyer_user_id, slot_id, service_address, offer_snapshot)
  values (p_order_id, p_product_id, v_seller, p_buyer_user_id, p_slot_id, p_address, p_offer);
  return true;
end;
$$;

create function public.begin_service_capture(p_order_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  b public.service_bookings%rowtype;
begin
  select * into b from public.service_bookings where order_id = p_order_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(b.seller_id::text, 683));
  update public.service_bookings set status = 'capturing'
  where order_id = p_order_id and (status = 'capturing' or (status = 'held' and expires_at > clock_timestamp()
    and exists (select 1 from public.service_slots s where s.id = slot_id and s.starts_at > clock_timestamp())));
  return found;
end;
$$;

create function public.mark_service_payment_captured()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.service_bookings set status = 'scheduled'
  where order_id = new.id and status = 'capturing';
  if not found and not exists (
    select 1 from public.service_bookings where order_id = new.id
      and status in ('scheduled','awaiting_customer','review','completed')
  ) then raise exception 'Service payment has no reserved appointment'; end if;
  return new;
end;
$$;
create trigger service_payment_captured after update of payment_status on public.orders
for each row when (new.fulfillment_method = 'service' and new.payment_status::text in ('paid','completed')
  and nullif(new.provider_capture_id, '') is not null)
execute function public.mark_service_payment_captured();

create function public.service_booking_action(p_order_id uuid, p_actor uuid, p_action text, p_details jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  b public.service_bookings%rowtype;
  v_seller boolean;
  v_start timestamptz;
  v_end timestamptz;
  v_slot uuid;
  v_distance numeric;
begin
  select * into b from public.service_bookings where order_id = p_order_id;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(b.seller_id::text, 683));
  perform 1 from public.orders o where o.id = p_order_id
    and lower(o.payment_status::text) in ('paid','completed')
    and nullif(o.provider_capture_id, '') is not null
    and coalesce(o.dispute_status::text, 'NONE') = 'NONE'
    and coalesce(lower(o.status::text), '') !~ '(refund|cancel|revers|fail|denied)'
    and not exists (select 1 from public.disputes d where d.order_id = o.id
      and (d.status in ('open','investigating','awaiting_response') or coalesce(d.refund_amount, 0) > 0))
  for update;
  if not found then return false; end if;
  select * into b from public.service_bookings where order_id = p_order_id for update;
  select starts_at, ends_at into v_start, v_end from public.service_slots where id = b.slot_id;
  v_seller := b.seller_id = p_actor or exists (
    select 1 from public.profiles p where p.id = b.seller_id and p.user_id = p_actor
  );

  if p_action = 'propose' and v_seller and b.status = 'scheduled' and b.before_photo is null
    and (p_details ? 'slotId' or p_details ? 'address') then
    if p_details ? 'slotId' and not exists (
      select 1 from public.available_service_provider_slots(b.seller_id) s where s.id = (p_details->>'slotId')::uuid
    ) then return false; end if;
    update public.service_bookings set change_proposal = p_details where order_id = p_order_id;
  elsif p_action = 'accept_change' and b.buyer_user_id = p_actor and b.change_proposal is not null
    and ((b.status = 'scheduled' and b.before_photo is null)
      or (b.status = 'review' and b.change_proposal->>'returnVisit' = 'true')) then
    v_slot := (b.change_proposal->>'slotId')::uuid;
    if v_slot is not null and not exists (
      select 1 from public.available_service_provider_slots(b.seller_id) s where s.id = v_slot
    ) then return false; end if;
    if b.change_proposal->>'returnVisit' = 'true' then
      update public.service_bookings set status = 'scheduled', slot_id = v_slot, before_photo = null,
        after_photo = null, issue = null, change_proposal = null,
        history = history || jsonb_build_array(jsonb_build_object('event','return_visit','at',clock_timestamp(),
          'previousSlot',b.slot_id,'before',b.before_photo,'after',b.after_photo,'issue',b.issue)) where order_id = p_order_id;
    else
      update public.service_bookings set slot_id = coalesce(v_slot, slot_id),
        service_address = coalesce(b.change_proposal->'address', service_address), change_proposal = null,
        history = history || jsonb_build_array(jsonb_build_object('event','change_accepted','at',clock_timestamp(),
          'previousSlot',b.slot_id,'previousAddress',b.service_address)) where order_id = p_order_id;
    end if;
  elsif p_action = 'decline_change' and b.buyer_user_id = p_actor and b.change_proposal is not null then
    update public.service_bookings set change_proposal = null where order_id = p_order_id;
  elsif p_action in ('before','after') and v_seller and b.status = 'scheduled'
    and (b.change_proposal is null or b.before_photo is not null)
    and clock_timestamp() >= v_start - interval '30 minutes'
    and p_details ? 'path' then
    if p_details ? 'position' and b.service_address ? 'position'
      and (p_details->'position'->>'accuracy')::numeric <= 100
      and (b.service_address->'position'->>'accuracy')::numeric <= 100 then
      v_distance := 6371000 * acos(least(1, greatest(-1,
        sin(radians((p_details->'position'->>'lat')::numeric)) *
        sin(radians((b.service_address->'position'->>'lat')::numeric)) +
        cos(radians((p_details->'position'->>'lat')::numeric)) *
        cos(radians((b.service_address->'position'->>'lat')::numeric)) *
        cos(radians((p_details->'position'->>'lng')::numeric - (b.service_address->'position'->>'lng')::numeric))
      )));
    end if;
    p_details := (p_details - 'position') || jsonb_build_object('recordedAt', clock_timestamp(),
      'location', case when v_distance > 200 then 'mismatch' when v_distance is not null then 'match' else 'unverified' end);
    if p_action = 'before' and b.before_photo is null then
      update public.service_bookings set before_photo = p_details where order_id = p_order_id;
    elsif p_action = 'after' and b.before_photo is not null and b.after_photo is null then
      update public.service_bookings set after_photo = p_details,
        status = case when 'mismatch' in (b.before_photo->>'location', p_details->>'location') then 'review' else 'awaiting_customer' end,
        issue = case when 'mismatch' in (b.before_photo->>'location', p_details->>'location') then 'Photo location requires staff review' end
        where order_id = p_order_id;
    else return false; end if;
  elsif p_action = 'confirm' and b.buyer_user_id = p_actor and b.status = 'awaiting_customer'
    and b.before_photo is not null and b.after_photo is not null then
    update public.service_bookings set status = 'completed', completed_at = clock_timestamp() where order_id = p_order_id;
  elsif p_action = 'report' and b.buyer_user_id = p_actor
    and b.status in ('scheduled','awaiting_customer','review','completed')
    and (p_details->>'issue' <> 'No-show' or clock_timestamp() >= v_end) then
    update public.service_bookings set status = 'review', issue = concat_ws(': ', p_details->>'issue', nullif(p_details->>'notes','')) where order_id = p_order_id;
  elsif p_action = 'staff_resume' and b.status = 'review' then
    update public.service_bookings set status = case when b.before_photo is not null and b.after_photo is not null
      then 'awaiting_customer' else 'scheduled' end, completed_at = null, issue = null, change_proposal = null where order_id = p_order_id;
  elsif p_action = 'staff_revisit' and b.status = 'review' and b.completed_at is null then
    v_slot := (p_details->>'slotId')::uuid;
    if not exists (select 1 from public.available_service_provider_slots(b.seller_id) s where s.id = v_slot) then
      return false;
    end if;
    update public.service_bookings set change_proposal = jsonb_build_object('slotId',v_slot,'returnVisit',true)
      where order_id = p_order_id;
  else return false; end if;
  return true;
end;
$$;

create function public.queue_service_review_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.owner_alert_outbox(event_key, payload)
  values ('service-review:' || new.order_id || ':' || clock_timestamp()::text,
    jsonb_build_object('title','Service booking requires review','order_id',new.order_id,
      'action','Open /admin/services to review this booking.'))
  on conflict (event_key) do nothing;
  return new;
end;
$$;
create trigger service_review_alert after update of status on public.service_bookings
for each row when (new.status = 'review' and old.status is distinct from new.status)
execute function public.queue_service_review_alert();

create function public.enforce_service_payout_hold()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_complete timestamptz;
  v_hold timestamptz;
begin
  select case when status = 'completed' then completed_at end into v_complete
  from public.service_bookings where order_id = new.order_id;
  if not found then return new; end if;
  v_hold := coalesce(v_complete + interval '336 hours', '9999-01-01 00:00:00+00');
  if tg_table_name = 'order_money_ledger' then
    if new.net_amount > 0 then new.hold_until := v_hold; end if;
  else
    new.hold_release_at := v_hold;
  end if;
  return new;
end;
$$;
create trigger service_aggregate_hold before insert or update of hold_release_at on public.payout_ledger
for each row execute function public.enforce_service_payout_hold();
create trigger service_snapshot_hold before insert or update of hold_release_at on public.payout_snapshots
for each row execute function public.enforce_service_payout_hold();
create trigger service_money_hold before insert or update of hold_until on public.order_money_ledger
for each row execute function public.enforce_service_payout_hold();

create function public.refresh_service_payout_hold()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.payout_ledger set hold_release_at = hold_release_at where order_id = new.order_id;
  update public.payout_snapshots set hold_release_at = hold_release_at where order_id = new.order_id;
  update public.order_money_ledger set hold_until = hold_until where order_id = new.order_id and net_amount > 0;
  return new;
end;
$$;
create trigger refresh_service_payout_hold after update of status, completed_at on public.service_bookings
for each row when (old.status is distinct from new.status and
  (old.status = 'completed' or new.status = 'completed'))
execute function public.refresh_service_payout_hold();

revoke all on function public.available_service_slots(uuid),
  public.reserve_service_booking(uuid,uuid,uuid,uuid,jsonb,jsonb), public.begin_service_capture(uuid),
  public.mark_service_payment_captured(), public.service_booking_action(uuid,uuid,text,jsonb),
  public.enforce_service_payout_hold(), public.refresh_service_payout_hold(), public.queue_service_review_alert() from public, anon, authenticated;
grant execute on function public.available_service_slots(uuid) to anon, authenticated, service_role;
grant execute on function public.reserve_service_booking(uuid,uuid,uuid,uuid,jsonb,jsonb),
  public.begin_service_capture(uuid), public.service_booking_action(uuid,uuid,text,jsonb) to service_role;

create function public.browse_local_services(p_zip text default '')
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(service)), '[]'::jsonb) from (
    select p.id, p.title, p.price, to_jsonb(p.images) as images, p.service_details->'zipCodes' as zip_codes
    from public.products p join public.service_offer_approvals a on a.product_id = p.id
    and a.active and a.approved_details = p.service_details
    where p.service_details is not null and p.is_active and p.status::text in ('active','store_only')
      and (p_zip = '' or p.service_details->'zipCodes' ? p_zip)
    order by p.title, p.id limit 100
  ) service;
$$;
revoke all on function public.browse_local_services(text) from public, anon, authenticated;
grant execute on function public.browse_local_services(text) to anon, authenticated;
