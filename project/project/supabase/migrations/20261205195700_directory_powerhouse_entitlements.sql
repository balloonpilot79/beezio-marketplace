-- Entitlements derive only from ownership verified by Beezio and the
-- server-maintained PayPal status on the existing directory membership.
create function public.has_directory_powerhouse(owner_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.directory_memberships m
    join public.profiles p on p.id = m.owner_profile_id
    join public.directory_crm_businesses b on b.owner_profile_id = p.id
    join public.directory_business_claims c on c.business_id = b.id
    where (p.id = owner_user_id or p.user_id = owner_user_id)
      and (c.claimant_id = p.user_id or c.claimant_id = p.id)
      and c.status = 'approved'
      and m.plan in ('growth', 'dominance')
      and m.paypal_status = 'ACTIVE'
      and m.paypal_subscription_id is not null
  );
$$;
revoke all on function public.has_directory_powerhouse(uuid) from public, anon, authenticated;
grant execute on function public.has_directory_powerhouse(uuid) to service_role;

-- Existing independent marketplace accounts keep their product-selling
-- workflows. The tier applies once an account enters the directory claim
-- funnel, not to all existing Beezio sellers or local classifieds.
create function public.directory_catalog_requires_subscription(owner_identity uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.directory_business_claims c
    left join public.profiles p on p.id = owner_identity or p.user_id = owner_identity
    where c.status in ('pending', 'approved')
      and (c.claimant_id = owner_identity or c.claimant_id = p.id or c.claimant_id = p.user_id)
  );
$$;
revoke all on function public.directory_catalog_requires_subscription(uuid) from public, anon, authenticated;

create function public.directory_catalog_can_publish()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    not public.directory_catalog_requires_subscription(auth.uid())
    or public.has_directory_powerhouse(auth.uid())
  );
$$;
revoke all on function public.directory_catalog_can_publish() from public, anon, authenticated;
grant execute on function public.directory_catalog_can_publish() to authenticated;

create function public.enforce_directory_catalog_entitlement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_new_publish boolean;
begin
  if tg_op = 'INSERT' then
    v_new_publish := true;
  else
    -- Leave existing inventory, captures, fulfillment and payout reconciliation
    -- untouched. Changing ownership, reactivation, or un-drafting a product is
    -- a new publish; reducing inventory or deactivating an item is not.
    v_new_publish := new.seller_id is distinct from old.seller_id
      or (new.is_active is true and old.is_active is not true)
      or (lower(coalesce(new.status,'')) in ('active','published','approved','live')
          and lower(coalesce(old.status,'')) not in ('active','published','approved','live'));
  end if;
  if v_new_publish and public.directory_catalog_requires_subscription(new.seller_id)
     and not public.has_directory_powerhouse(new.seller_id) then
    raise exception 'An active Beezio Powerhouse plan is required to add or publish catalog products.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_directory_catalog_entitlement() from public, anon, authenticated;
create trigger enforce_directory_catalog_entitlement
before insert or update of seller_id, is_active, status on public.products
for each row execute function public.enforce_directory_catalog_entitlement();
