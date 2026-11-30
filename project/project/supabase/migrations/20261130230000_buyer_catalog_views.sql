-- The buyer catalog is a read-only projection of published listings. Internal
-- payout calculations continue to use the original tables on the server.
create view public.buyer_products with (security_barrier = true) as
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
       ) end as service_details
from public.products
where status in ('active', 'store_only') and coalesce(is_active, true);

create view public.buyer_product_variants with (security_barrier = true) as
select v.id, v.product_id, v.title, v.currency, v.price, v.calculated_customer_price,
       v.compare_at_price, v.image_url, v.attributes, v.inventory, v.is_active,
       v.created_at, v.option1_name, v.option1_value, v.option2_name, v.option2_value,
       v.option3_name, v.option3_value, v.in_stock, v.shipping_reserve_amount,
       v.retail_price_cents, v.cj_variant_id, v.cj_vid, v.external_variant_id,
       v.sku, v.variant_display_sku, v.searchable_codes
from public.product_variants v join public.buyer_products p on p.id = v.product_id
where v.is_active and coalesce(v.in_stock, true) and coalesce(p.in_stock, true);

revoke all on public.buyer_products, public.buyer_product_variants from public, anon, authenticated;
grant select on public.buyer_products, public.buyer_product_variants to anon, authenticated, service_role;
