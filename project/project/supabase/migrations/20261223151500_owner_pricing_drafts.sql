-- Private price proposals only: no existing billing catalogs, flags, payments,
-- subscriptions, entitlements or checkout behavior are changed by this migration.
begin;
create table public.business_pricing_drafts (
  offer_key text not null check (offer_key in ('daily_deal','daily_deal_week','featured_business','featured_business_month','weekly_boost','monthly_boost','monthly_business_plan','verified_pro','category_sponsor','pro_retailer','enterprise_retailer','re_agent','re_brokerage','auto_independent','auto_franchise','property_visibility','rental_visibility','vehicle_visibility','private_home_visibility')),
  scope_key text not null default 'all',
  market_tier text check (market_tier in ('small','medium','large')),
  market_city text check (length(market_city) between 1 and 100),
  market_state text check (market_state ~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$'),
  target_owner_id uuid references auth.users(id) on delete cascade,
  price_cents integer check (price_cents between 0 and 100000000),
  term_days integer check (term_days between 1 and 366),
  valid_until date,
  note text not null default '' check (length(note) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id), -- null only for the migration-seeded owner-approved launch proposals
  primary key (offer_key, scope_key),
  check ((market_city is null) = (market_state is null)),
  check (market_city is null or (target_owner_id is null and market_tier is null and market_city = lower(trim(market_city)))),
  check (market_tier is null or (target_owner_id is null and market_city is null)),
  check (scope_key = case when target_owner_id is not null then target_owner_id::text when market_city is not null then 'town:' || market_state || ':' || market_city when market_tier is not null then 'tier:' || market_tier else 'all' end),
  check (target_owner_id is null or valid_until is not null)
);
-- Owner approved December 23, 2026 in the Beezio pricing conversation.
-- The migration seeds only private standard proposals; no town tiers, live
-- prices, entitlements or payment products are activated.
insert into public.business_pricing_drafts (offer_key, scope_key, price_cents, term_days, note) values
  ('daily_deal','all',500,1,'Owner-approved launch proposal: one 24-hour Daily Deal.'),
  ('daily_deal_week','all',2000,7,'Owner-approved launch proposal: seven-day Daily Deal.'),
  ('featured_business','all',1500,7,'Owner-approved launch proposal: seven-day featured business.'),
  ('featured_business_month','all',3900,30,'Owner-approved launch proposal: 30-day featured business.'),
  ('monthly_business_plan','all',4900,30,'Owner-approved launch proposal: 30-day featured business plus four single-day Daily Deal placements.'),
  ('property_visibility','all',200,null,'Owner-approved launch proposal: first five simultaneous active slots free; each additional slot $2 per month, billed together; reusable.'),
  ('rental_visibility','all',200,null,'Owner-approved launch proposal: first five simultaneous active slots free; each additional slot $2 per month, billed together; reusable.'),
  ('vehicle_visibility','all',200,null,'Owner-approved launch proposal: first five simultaneous active slots free; each additional slot $2 per month, billed together; reusable.'),
  ('private_home_visibility','all',200,null,'Owner-approved launch proposal: first five simultaneous active slots free; each additional slot $2 per month, billed together; reusable.');
alter table public.business_pricing_drafts enable row level security;
revoke all on public.business_pricing_drafts from public,anon,authenticated,service_role;
grant select, insert, update, delete on public.business_pricing_drafts to authenticated;
create policy owner_pricing_read on public.business_pricing_drafts for select to authenticated
  using (public.is_beezio_admin());
create policy owner_pricing_insert on public.business_pricing_drafts for insert to authenticated
  with check (public.is_beezio_admin() and updated_by = (select auth.uid()));
create policy owner_pricing_update on public.business_pricing_drafts for update to authenticated
  using (public.is_beezio_admin()) with check (public.is_beezio_admin() and updated_by = (select auth.uid()));
create policy owner_pricing_delete on public.business_pricing_drafts for delete to authenticated
  using (public.is_beezio_admin());
create function public.stamp_business_pricing_draft() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
create trigger stamp_business_pricing_draft before insert or update on public.business_pricing_drafts
  for each row execute function public.stamp_business_pricing_draft();
commit;
