-- Optional discovery reach; existing listings keep their current visibility.
alter table public.products
  add column distribution_scope text
  constraint products_valid_distribution_scope
  check (distribution_scope is null or distribution_scope in ('local', 'state', 'nationwide'));

-- Keep all existing buyer columns and visibility protections; append reach for fallback readers.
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
       local_listing_city, distribution_scope
from public.products
where status in ('active', 'store_only') and coalesce(is_active, true)
  and is_digital is distinct from true;
