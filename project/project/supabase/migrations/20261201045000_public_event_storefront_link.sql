-- Let visitors match a published event to its business storefront.
-- Existing row policies still limit public access to published, unexpired events.
grant select (owner_user_id) on table public.business_events to anon;
