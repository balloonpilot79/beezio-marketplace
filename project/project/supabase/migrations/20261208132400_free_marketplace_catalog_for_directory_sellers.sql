-- Publishing standard marketplace products is part of the free seller store.
-- A directory claim must not remove an existing seller's ability to publish.
-- Products still use existing grants, ownership RLS and listing moderation.
-- Paid placements, bulk classified imports, and other directory entitlements
-- continue to use has_directory_powerhouse and are deliberately untouched.
drop trigger if exists enforce_directory_catalog_entitlement on public.products;

create or replace function public.directory_catalog_can_publish()
returns boolean language sql stable security invoker set search_path = '' as $$
  select auth.uid() is not null;
$$;
revoke all on function public.directory_catalog_can_publish() from public, anon, authenticated;
grant execute on function public.directory_catalog_can_publish() to authenticated;
