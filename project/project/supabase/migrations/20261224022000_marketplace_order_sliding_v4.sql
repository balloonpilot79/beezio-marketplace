-- REVIEW ONLY: staged schema prerequisite for isolated V4 catalog opt-in.
-- Defaults do not reprice any listing or activate a provider.
alter table public.products
  drop constraint products_marketplace_pricing_version_check,
  add constraint products_marketplace_pricing_version_check check (
    marketplace_pricing_version is null or marketplace_pricing_version in ('marketplace-item-v2','marketplace-item-v4')
  );

alter table public.orders
  drop constraint orders_marketplace_pricing_version_check,
  add constraint orders_marketplace_pricing_version_check check (
    marketplace_pricing_version is null or marketplace_pricing_version in ('marketplace-item-v2','marketplace-order-v3','marketplace-order-v4')
  ),
  drop constraint marketplace_order_processing_snapshot_check,
  add constraint marketplace_order_processing_snapshot_check check (
    case when marketplace_pricing_version in ('marketplace-order-v3','marketplace-order-v4')
      then marketplace_order_processing_cents is not null and marketplace_order_processing_cents >= 0
      else marketplace_order_processing_cents is null end
  ),
  add column marketplace_v4_fee_cents integer,
  add constraint marketplace_v4_fee_snapshot_check check (
    case when marketplace_pricing_version = 'marketplace-order-v4'
      then marketplace_v4_fee_cents is not null and marketplace_v4_fee_cents in (0,150,300)
      else marketplace_v4_fee_cents is null end
  );

-- The existing founding-referral program remains intact for V3. V4 may
-- coexist only while that program has no open enrollment or enrolled rights.
-- The settings row is locked for the current transaction to serialize against
-- an enrollment-opening administrative change. This returns only a boolean.
create function public.marketplace_v4_referral_scope_ready()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  can_enroll boolean;
begin
  select s.enrollment_open into can_enroll
    from beezio_founding_private.settings s where s.singleton for share;
  if not found or can_enroll then return false; end if;
  return not exists (select 1 from beezio_founding_private.enrollments)
     and not exists (select 1 from beezio_founding_private.purchase_attribution);
end
$$;
revoke all on function public.marketplace_v4_referral_scope_ready() from public, anon, authenticated, service_role;
grant execute on function public.marketplace_v4_referral_scope_ready() to service_role;

-- Separate trigger preserves the deployed guard for other historical terms.
create function public.guard_marketplace_v4_fee_snapshot()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.marketplace_v4_fee_cents is not null and
       current_user not in ('postgres', 'service_role', 'supabase_admin') then
      raise exception 'Only the payment server may set V4 fee terms';
    end if;
    if new.marketplace_pricing_version = 'marketplace-order-v4' and not public.marketplace_v4_referral_scope_ready() then
      raise exception 'V4 founding referral compatibility not verified';
    end if;
  elsif new.marketplace_v4_fee_cents is distinct from old.marketplace_v4_fee_cents then
    raise exception 'V4 fee terms are immutable';
  end if;
  return new;
end
$$;
revoke all on function public.guard_marketplace_v4_fee_snapshot() from public;
create trigger guard_marketplace_v4_fee_snapshot before insert or update on public.orders
  for each row execute function public.guard_marketplace_v4_fee_snapshot();
