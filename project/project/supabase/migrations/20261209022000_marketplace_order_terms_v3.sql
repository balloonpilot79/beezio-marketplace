-- Only orders use the versioned V3 terms; existing catalog item economics and
-- historical orders stay unchanged until the separate client rollout is ready.
alter table public.orders
  drop constraint orders_marketplace_pricing_version_check,
  add constraint orders_marketplace_pricing_version_check check (
    marketplace_pricing_version is null or marketplace_pricing_version in ('marketplace-item-v2', 'marketplace-order-v3')
  ),
  add column marketplace_order_processing_cents integer,
  add constraint marketplace_order_processing_snapshot_check check (
    case when marketplace_pricing_version = 'marketplace-order-v3'
      then marketplace_order_processing_cents is not null and marketplace_order_processing_cents >= 0
      else marketplace_order_processing_cents is null end
  );

create or replace function public.guard_marketplace_order_terms()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.marketplace_pricing_version is not null and
       current_user not in ('postgres', 'service_role', 'supabase_admin') then
      raise exception 'Only the payment server may set marketplace order terms';
    end if;
  elsif new.marketplace_pricing_version is distinct from old.marketplace_pricing_version
     or new.marketplace_seller_referrer_id is distinct from old.marketplace_seller_referrer_id
     or new.marketplace_buyer_referrer_id is distinct from old.marketplace_buyer_referrer_id
     or new.marketplace_order_processing_cents is distinct from old.marketplace_order_processing_cents then
    raise exception 'Marketplace order terms are immutable';
  end if;
  return new;
end
$$;
