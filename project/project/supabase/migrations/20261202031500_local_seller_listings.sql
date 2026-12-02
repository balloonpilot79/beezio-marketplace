alter table public.products
  add column local_listing_city text,
  add column local_listing_standalone boolean not null default false,
  add constraint products_local_listing_scope check (
    (local_listing_city is null and not local_listing_standalone)
    or (
      char_length(btrim(local_listing_city)) between 1 and 80
      and local_listing_city is not null
      and pickup_mode is not distinct from 'pickup'
      and pickup_state is not null and pickup_state ~ '^[A-Z]{2}$'
      and pickup_zip is not null and pickup_zip ~ '^[0-9]{5}$'
      and is_digital is distinct from true
      and has_variants is distinct from true
      and restaurant_special is distinct from true
      and service_details is null
      and nullif(btrim(dropship_provider), '') is null
      and coalesce(nullif(btrim(source_platform), ''), 'manual') = 'manual'
      and vendor_managed_stock
      and track_inventory is true
    )
  );

-- Run after the existing vendor stock guard. Local listings start in the
-- same managed inventory system as other sellers' physical stock.
create function public.initialize_local_listing_stock()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.local_listing_city is not null then
    if tg_op = 'UPDATE' and old.local_listing_city is null then
      raise exception 'Create a local listing separately from an existing listing';
    end if;
    if tg_op = 'INSERT' then
      if new.stock_quantity is null or new.stock_quantity < 1 then
        raise exception 'Enter a positive quantity for the local listing';
      end if;
      new.vendor_managed_stock := true;
      new.track_inventory := true;
      new.total_inventory := new.stock_quantity;
    end if;
  elsif tg_op = 'UPDATE' and old.local_listing_city is not null then
    raise exception 'A local listing must retain its pickup location';
  end if;
  return new;
end;
$$;

revoke execute on function public.initialize_local_listing_stock() from public, anon, authenticated;
create trigger trg_initialize_local_listing_stock
  before insert or update on public.products
  for each row execute function public.initialize_local_listing_stock();

create or replace view public.buyer_products with (security_barrier = true) as
select id, title, description, price, calculated_customer_price, currency,
       images, videos, category, beezio_category_id, beezio_category_id as category_id, seller_id, is_active, status,
       stock_quantity, total_inventory, in_stock, track_inventory, inventory_source,
       affiliate_enabled, is_promotable, direct_marketplace_listing,
       shipping_cost, shipping_price, shipping_reserve_amount, shipping_options,
       requires_shipping, is_digital, has_variants, source, source_platform,
       dropship_provider, lineage, created_at, primary_image_url, primary_image_url as image_url, item_condition,
       condition_notes, merchandise_types, pickup_mode, pickup_state, pickup_zip,
       restaurant_special, restaurant_window, digital_download_instructions,
       digital_return_policy_notice, external_id, average_rating, review_count, tags,
       case when service_details is not null then jsonb_build_object(
         'kind', service_details->'kind', 'terms', service_details->'terms',
         'zipCodes', service_details->'zipCodes'
       ) end as service_details,
       local_listing_city
from public.products
where status in ('active', 'store_only') and coalesce(is_active, true);
