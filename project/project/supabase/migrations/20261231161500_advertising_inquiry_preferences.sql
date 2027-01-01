begin;
-- Non-binding campaign window and repeat-interest only: no billing or ad reservation.
alter table public.business_advertising_inquiries
  add column package_key text not null default 'undecided'
    check (package_key in ('undecided','daily_deal','daily_deal_week','featured_business','featured_business_month','monthly_business_plan')),
  add column repeat_interest text not null default 'one_time'
    check (repeat_interest in ('one_time','monthly_interest')),
  add constraint inquiry_package_window_check check (
    package_key='undecided'
    or (package_key='daily_deal' and ends_on-starts_on=0)
    or (package_key in ('daily_deal_week','featured_business') and ends_on-starts_on=6)
    or (package_key in ('featured_business_month','monthly_business_plan') and ends_on-starts_on=29)
  );
create or replace function public.submit_business_advertising_inquiry(
  p_id uuid, p_owner uuid, p_email text,p_details jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  existing uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text, 7859402));
  select id into existing from public.business_advertising_inquiries where id=p_id and owner_user_id=p_owner;
  if found then return existing; end if;
  if (select count(*) from public.business_advertising_inquiries where owner_user_id=p_owner and status <> 'closed')>=3
    or (select count(*) from public.business_advertising_inquiries where owner_user_id=p_owner and created_at>=now()-interval '24 hours')>=5 then
    raise exception using errcode='P0001',message='INQUIRY_LIMIT';
  end if;
  if (p_details->>'starts_on')::date < (now() at time zone 'UTC')::date then
    raise exception using errcode='22023',message='INQUIRY_DATE';
  end if;
  insert into public.business_advertising_inquiries(id,owner_user_id,contact_email,business_name,website,scope,city,state,radius_miles,starts_on,ends_on,budget,notes,package_key,repeat_interest)
  values(p_id,p_owner,p_email,p_details->>'business_name',p_details->>'website',p_details->>'scope',p_details->>'city',p_details->>'state',
    (p_details->>'radius_miles')::smallint,(p_details->>'starts_on')::date,(p_details->>'ends_on')::date,p_details->>'budget',p_details->>'notes',coalesce(p_details->>'package_key','undecided'),coalesce(p_details->>'repeat_interest','one_time'));
  return p_id;
end;
$$;
revoke all on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb) to service_role;
commit;
