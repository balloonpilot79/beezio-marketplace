-- A reversible pause; no existing products, order records, files, or entitlements are changed.
create or replace function beezio_security.enforce_digital_commerce_pause()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if tg_op = 'INSERT' then
    if new.is_digital is true then
      raise exception 'New digital product sales are paused.' using errcode = '23514';
    end if;
  elsif new.is_digital is distinct from old.is_digital
    and (new.is_digital is true or old.is_digital is true) then
    raise exception 'Digital listings cannot change product type during the sales pause.' using errcode = '23514';
  elsif new.is_digital is true and (
    (new.is_active is true and old.is_active is distinct from true)
    or (new.status in ('active', 'store_only') and new.status is distinct from old.status)
    or (new.is_promotable is true and old.is_promotable is distinct from true)
    or (new.affiliate_enabled is true and old.affiliate_enabled is distinct from true)
    or (new.direct_marketplace_listing is true and old.direct_marketplace_listing is distinct from true)
  ) then
    raise exception 'New digital product sales are paused.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger enforce_digital_commerce_pause
before insert or update on public.products
for each row execute function beezio_security.enforce_digital_commerce_pause();

-- Direct catalog source rows are already restricted; maintain unchanged owner/admin access.
-- Paid order and download endpoints use the canonical service-role order and entitlement records.
create policy "Pause digital catalog reads for non-owners"
on public.products as restrictive for select to authenticated
using (
  is_digital is distinct from true
  or seller_id = (select auth.uid())
  or exists (select 1 from public.profiles p
             where p.id = products.seller_id and p.user_id = (select auth.uid()))
  or (select public.is_beezio_admin())
);

-- The owner-executed buyer projection is independent of source-table RLS.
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
where status in ('active', 'store_only') and coalesce(is_active, true)
  and is_digital is distinct from true;
