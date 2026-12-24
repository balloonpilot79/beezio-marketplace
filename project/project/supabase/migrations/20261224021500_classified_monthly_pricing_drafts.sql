-- New owner-approved monthly classified listing-space proposals only.
-- Keep old per-slot drafts for audit; never reinterpret them as monthly plans.
-- No live checkout products, subscriptions, entitlements or payment settings change.
begin;
alter table public.business_pricing_drafts drop constraint business_pricing_drafts_offer_key_check;
alter table public.business_pricing_drafts add constraint business_pricing_drafts_offer_key_check check (offer_key in (
  'daily_deal','daily_deal_week','featured_business','featured_business_month','weekly_boost','monthly_boost','monthly_business_plan','verified_pro','category_sponsor','pro_retailer','enterprise_retailer','re_agent','re_brokerage','auto_independent','auto_franchise',
  'property_visibility','rental_visibility','vehicle_visibility','private_home_visibility',
  'property_visibility_25','rental_visibility_25','vehicle_visibility_25','private_home_visibility_25',
  'property_visibility_unlimited','rental_visibility_unlimited','vehicle_visibility_unlimited','private_home_visibility_unlimited'
));
insert into public.business_pricing_drafts (offer_key, scope_key, price_cents, term_days, note)
select prefix || suffix, 'all', price, null, description
from (values ('property_visibility'),('rental_visibility'),('vehicle_visibility'),('private_home_visibility')) as categories(prefix)
cross join (values
  ('_25',1500,'Owner-approved monthly proposal: first five concurrent active spots always free; 6–25 total active slots $15/month flat; no per-listing payment.'),
  ('_unlimited',2999,'Owner-approved monthly proposal: first five concurrent active spots always free; 26+ unlimited active slots $29.99/month flat; no per-listing payment.')
) as tiers(suffix,price,description)
on conflict (offer_key,scope_key) do nothing;
commit;
