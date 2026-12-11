-- Record signed PayPal refund events requiring review and atomically hold the
-- unpaid amounts. This never schedules a payout or requests a PayPal refund.
begin;
create table public.marketplace_refund_reviews (
  provider_event_id text primary key,
  order_id uuid not null references public.orders(id),
  provider_capture_id text not null,
  provider_refund_id text,
  reported_cumulative_amount numeric,
  reported_currency text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index marketplace_refund_reviews_order_idx on public.marketplace_refund_reviews(order_id)
  where resolved_at is null;
alter table public.marketplace_refund_reviews enable row level security;
revoke all on public.marketplace_refund_reviews from public, anon, authenticated;
grant select on public.marketplace_refund_reviews to service_role;

create function public.hold_marketplace_refund_for_review(
  p_order_id uuid,
  p_provider_event_id text,
  p_capture_id text,
  p_refund_id text,
  p_reported_amount numeric,
  p_reported_currency text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype;
begin
  select * into strict v_order from public.orders where id = p_order_id for update;
  if v_order.provider_capture_id is distinct from p_capture_id
     or coalesce(length(p_provider_event_id),0) not between 1 and 128 then
    raise exception 'Refund review does not match this order';
  end if;
  -- An older, partial notification must not reopen a completed full refund.
  if lower(coalesce(v_order.payment_status::text,'')) in ('refunded','canceled','cancelled') then
    return false;
  end if;
  insert into public.marketplace_refund_reviews (
    provider_event_id, order_id, provider_capture_id, provider_refund_id,
    reported_cumulative_amount, reported_currency
  ) values (
    p_provider_event_id, p_order_id, p_capture_id, nullif(p_refund_id,''),
    p_reported_amount, nullif(p_reported_currency,'')
  ) on conflict (provider_event_id) do nothing;
  if not found then return false; end if;
  update public.orders set payment_status='refund_pending', dispute_status='OPEN', updated_at=now()
    where id=p_order_id;
  update public.payout_ledger set status='ON_HOLD_DISPUTE', updated_at=now()
    where order_id=p_order_id and status in ('PENDING_HOLD','READY_TO_PAY');
  update public.payout_snapshots set status='ON_HOLD_DISPUTE', updated_at=now()
    where order_id=p_order_id and status in ('PENDING_HOLD','READY_TO_PAY');
  update public.order_money_ledger set status='on_hold_dispute', updated_at=now()
    where order_id=p_order_id and status in ('held','ready');
  return true;
end;
$$;
revoke all on function public.hold_marketplace_refund_for_review(uuid,text,text,text,numeric,text)
  from public, anon, authenticated;
grant execute on function public.hold_marketplace_refund_for_review(uuid,text,text,text,numeric,text)
  to service_role;
commit;
