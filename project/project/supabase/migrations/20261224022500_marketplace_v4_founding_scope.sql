-- Staged review only: preserve V3 attribution and allow positive-fee V4.
-- Zero-fee V4 cannot establish a new founding attribution or earn rewards.
begin;
alter table public.orders
  drop constraint founding_auto_attribution_requires_order_v3,
  add constraint founding_auto_attribution_order_scope
    check (not founding_auto_attribution_v1 or coalesce(
      marketplace_pricing_version = 'marketplace-order-v3'
      or (marketplace_pricing_version = 'marketplace-order-v4' and marketplace_v4_fee_cents > 0), false));

create or replace function public.resolve_founding_purchase_attribution(
  p_order_id uuid, p_provider_order_id text, p_capture_id text, p_paid_at timestamptz,
  p_capture_amount numeric default null, p_capture_currency text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  o public.orders%rowtype;
  v_referrer uuid;
  v_capture text;
  v_paid_at timestamptz;
  v_buyer_user uuid;
  v_seller_user uuid;
begin
  select * into strict o from public.orders where id = p_order_id for update;
  if not o.founding_auto_attribution_v1 or not coalesce((o.marketplace_pricing_version = 'marketplace-order-v3'
       or (o.marketplace_pricing_version = 'marketplace-order-v4' and o.marketplace_v4_fee_cents > 0)), false)
     or o.buyer_id is null or o.seller_id is null or o.buyer_id = o.seller_id then
    return null;
  end if;
  if lower(coalesce(o.status::text, '')) ~ 'refund|cancel|void|revers'
     or lower(coalesce(o.payment_status::text, '')) ~ 'refund|cancel|void|revers'
     or upper(coalesce(o.dispute_status::text, '')) in ('OPEN', 'LOST')
     or lower(coalesce(o.fulfillment_method::text, '')) in ('service', 'digital', 'restaurant')
     or o.total_charged is null or o.total_charged <= 0 or upper(coalesce(o.currency, '')) <> 'USD' then
    return null;
  end if;
  if nullif(btrim(p_capture_id), '') is null or nullif(btrim(p_provider_order_id), '') is null
     or p_provider_order_id is distinct from o.provider_order_id
     or upper(coalesce(o.payment_provider::text, '')) <> 'PAYPAL'
     or (nullif(o.provider_capture_id, '') is not null and p_capture_id <> o.provider_capture_id)
     or not (coalesce((o.payment_status::text = 'paid' and o.provider_capture_id = p_capture_id), false)
          or coalesce((p_capture_amount = o.total_charged and upper(p_capture_currency) = 'USD'), false)) then
    raise exception 'Founding attribution requires a matching completed PayPal capture';
  end if;
  v_paid_at := coalesce(o.paid_at, p_paid_at);
  if v_paid_at is null then raise exception 'Founding attribution requires a confirmed payment time'; end if;
  select a.capture_id, a.referrer_profile_id into v_capture, v_referrer
    from beezio_founding_private.order_attribution a where a.order_id = p_order_id;
  if found then
    if v_capture <> p_capture_id then raise exception 'Founding attribution capture mismatch'; end if;
    return v_referrer;
  end if;

  -- Distinct orders for the same buyer serialize against this database row.
  select p.user_id into strict v_buyer_user from public.profiles p where p.id = o.buyer_id for update;
  select p.user_id into strict v_seller_user from public.profiles p where p.id = o.seller_id;
  if v_buyer_user = v_seller_user then return null; end if;

  -- A prior automatic decision was made only after validating preexisting
  -- explicit attribution. Later attempts cannot replace that decision.
  select a.referrer_profile_id into v_referrer from beezio_founding_private.purchase_attribution a
    where a.buyer_profile_id = o.buyer_id;
  if v_referrer is null then
    v_referrer := o.marketplace_buyer_referrer_id;
    if v_referrer is not null and not exists (select 1 from public.profiles p
      where p.id = v_referrer and p.id <> o.buyer_id and p.user_id is distinct from v_buyer_user)
    then v_referrer := null; end if;
  end if;
  if v_referrer is null then
    v_referrer := public.resolve_lifetime_affiliate_referrer(o.buyer_id, v_paid_at);
    if v_referrer is not null and not exists (select 1 from public.profiles p
      where p.id = v_referrer and p.id <> o.buyer_id and p.user_id is distinct from v_buyer_user)
    then v_referrer := null; end if;
  end if;
  if v_referrer is null then
    select r.influencer_profile_id into v_referrer
      from public.influencer_referrals r join public.profiles p on p.id = r.influencer_profile_id
      where r.recruited_profile_id = o.buyer_id and r.recruited_role = 'buyer'
        and r.created_at <= v_paid_at and p.id <> o.buyer_id and p.user_id is distinct from v_buyer_user
        and (lower(coalesce(p.role::text, '')) = 'influencer'
          or lower(coalesce(p.primary_role::text, '')) = 'influencer'
          or exists (select 1 from public.user_roles u where u.user_id in (p.id, p.user_id)
            and u.role::text in ('buyer', 'influencer') and u.is_active));
  end if;
  if v_referrer is null and exists (select 1 from beezio_founding_private.enrollments e
      where e.profile_id = o.seller_id and e.enrolled_at <= v_paid_at) then
    insert into beezio_founding_private.purchase_attribution
      (buyer_profile_id, referrer_profile_id, first_paid_order_id, attributed_at)
      values (o.buyer_id, o.seller_id, o.id, v_paid_at)
      on conflict (buyer_profile_id) do nothing;
    select a.referrer_profile_id into strict v_referrer from beezio_founding_private.purchase_attribution a
      where a.buyer_profile_id = o.buyer_id;
  end if;
  insert into beezio_founding_private.order_attribution(order_id,capture_id,referrer_profile_id)
    values (o.id,p_capture_id,v_referrer);
  return v_referrer;
end
$$;
revoke all on function public.resolve_founding_purchase_attribution(uuid,text,text,timestamptz,numeric,text)
  from public, anon, authenticated, service_role;
grant execute on function public.resolve_founding_purchase_attribution(uuid,text,text,timestamptz,numeric,text)
  to service_role;

commit;
