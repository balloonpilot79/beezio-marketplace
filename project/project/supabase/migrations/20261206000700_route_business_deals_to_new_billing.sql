-- Leave historical promotions, older captured charges and non-enrolled shops
-- alone. New business-plan accounts schedule Daily Deals through their
-- entitlement or the verified one-time checkout, never the old waived form.
begin;
create function public.guard_b2b_daily_deal_route() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.placement='daily_deal' and new.ad_checkout_id is null
    and exists(select from public.b2b_businesses b where b.owner_user_id=new.owner_user_id) then
    raise exception 'Schedule this Daily Deal from your Business plan dashboard.' using errcode='42501';
  end if;
  return new;
end $$;
create trigger beezio_b2b_route_daily_deal before insert on public.business_promotions
  for each row execute function public.guard_b2b_daily_deal_route();
revoke all on function public.guard_b2b_daily_deal_route() from public,anon,authenticated,service_role;
commit;
