-- NULL retains legacy seller economics and historical order terms.
alter table public.products add column marketplace_pricing_version text
  check (marketplace_pricing_version is null or marketplace_pricing_version = 'marketplace-item-v2');

alter table public.orders add column marketplace_pricing_version text
  check (marketplace_pricing_version is null or marketplace_pricing_version = 'marketplace-item-v2'),
  add column marketplace_seller_referrer_id uuid,
  add column marketplace_buyer_referrer_id uuid,
  add constraint marketplace_referral_snapshot_requires_version check (
    marketplace_pricing_version is not null or
    (marketplace_seller_referrer_id is null and marketplace_buyer_referrer_id is null)
  );

-- Only trusted server-created orders can snapshot terms. Even the payment
-- worker cannot overwrite them during capture, webhook retries, or refunds.
create function public.guard_marketplace_order_terms()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.marketplace_pricing_version is not null and
       current_user not in ('postgres', 'service_role', 'supabase_admin') then
      raise exception 'Only the payment server may set marketplace order terms';
    end if;
  elsif new.marketplace_pricing_version is distinct from old.marketplace_pricing_version
     or new.marketplace_seller_referrer_id is distinct from old.marketplace_seller_referrer_id
     or new.marketplace_buyer_referrer_id is distinct from old.marketplace_buyer_referrer_id then
    raise exception 'Marketplace order terms are immutable';
  end if;
  return new;
end
$$;
revoke all on function public.guard_marketplace_order_terms() from public;
create trigger guard_marketplace_order_terms
before insert or update on public.orders
for each row execute function public.guard_marketplace_order_terms();

-- Order amounts still flow through the existing finalization RPC, which also
-- updates status. Block user-authenticated writes to money and attribution
-- on versioned rows without interfering with trusted payment workers.
create function public.guard_marketplace_order_amounts()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.marketplace_pricing_version is not null and
     current_user not in ('postgres', 'service_role', 'supabase_admin') and
     (new.total_charged is distinct from old.total_charged or
      new.total_amount is distinct from old.total_amount or
      new.subtotal_listing is distinct from old.subtotal_listing or
      new.shipping_amount is distinct from old.shipping_amount or
      new.tax_amount is distinct from old.tax_amount or
      new.currency is distinct from old.currency or
      new.seller_id is distinct from old.seller_id or
      new.partner_id is distinct from old.partner_id or
      new.buyer_id is distinct from old.buyer_id or
      new.provider_order_id is distinct from old.provider_order_id or
      new.provider_capture_id is distinct from old.provider_capture_id or
      new.payment_status is distinct from old.payment_status) then
    raise exception 'Only the payment server may change marketplace payment records';
  end if;
  return new;
end
$$;
revoke all on function public.guard_marketplace_order_amounts() from public;
create trigger guard_marketplace_order_amounts before update on public.orders
for each row execute function public.guard_marketplace_order_amounts();
