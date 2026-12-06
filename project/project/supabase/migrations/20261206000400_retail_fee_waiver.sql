-- Server-only lookup used by price displays and the PayPal order creator.
-- Products can reference either a profile ID or an auth user ID. Never grant
-- a waiver when a seller key maps to more than one account. Existing paid
-- entitlements survive temporarily disabling new purchases.
create or replace function public.retail_fee_waiver_seller_ids(p_seller_ids uuid[])
returns table(seller_id uuid)
language sql stable security invoker
set search_path = ''
as $$
  with requested as (
    select distinct input.seller_id
    from unnest(p_seller_ids) input(seller_id)
    where input.seller_id is not null
    limit 100
  ),
  matched_accounts as (
    select distinct requested.seller_id, profile.user_id as owner_user_id
    from requested
    join public.profiles profile
      on profile.id = requested.seller_id or profile.user_id = requested.seller_id
    where profile.user_id is not null
  ),
  unambiguous_accounts as (
    select matched.seller_id, (array_agg(matched.owner_user_id))[1] as owner_user_id
    from matched_accounts matched
    group by matched.seller_id
    having count(*) = 1
  )
  select account.seller_id
  from unambiguous_accounts account
  join public.business_entitlements entitlement using (owner_user_id)
  where entitlement.status = 'active' and entitlement.period_start <= now() and entitlement.period_end > now()
    and entitlement.zero_platform_fee
    and entitlement.plan_slug in ('pro_retailer', 'enterprise_retailer');
$$;

revoke all on function public.retail_fee_waiver_seller_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.retail_fee_waiver_seller_ids(uuid[]) to service_role;
