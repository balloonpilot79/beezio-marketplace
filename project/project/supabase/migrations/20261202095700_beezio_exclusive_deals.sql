alter table public.business_promotions
  add column beezio_exclusive boolean not null default false,
  add constraint business_promotions_exclusive_daily_deal check (
    not beezio_exclusive or (placement = 'daily_deal' and coalesce(length(btrim(description)), 0) > 0)
  );

create or replace function public.record_business_ad_capture(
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
      ad_checkout_id, beezio_exclusive
    ) values (
      checkout.owner_user_id, checkout.placement,
      (select p.id from public.products p where p.id = (checkout.details->>'product_id')::uuid
        and p.is_active and (p.seller_id = checkout.owner_user_id or exists (
          select 1 from public.profiles s where s.id = p.seller_id and s.user_id = checkout.owner_user_id
        )) for share of p),
      checkout.details->>'title', checkout.details->>'description', checkout.details->>'city',
      checkout.details->>'state', checkout.details->>'zip', checkout.details->>'image_url',
      (window_item->>'starts_at')::timestamptz, (window_item->>'ends_at')::timestamptz, checkout.id,
      checkout.placement = 'daily_deal' and coalesce(checkout.details->'beezio_exclusive' = 'true'::jsonb, false)
    );
  end loop;
end;
$$;
