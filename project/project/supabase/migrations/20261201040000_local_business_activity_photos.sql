-- Presentation fields for listings stored by the existing business tools.
alter table public.business_promotions add column if not exists image_url text;
alter table public.business_menu_items add column if not exists image_url text;
