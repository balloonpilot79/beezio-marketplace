begin;
-- Private, non-binding advertising interest. It is not an ad, booking, charge or membership.
create table public.business_advertising_inquiries (
  id uuid primary key,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  contact_email text not null check (length(contact_email) between 3 and 254),
  business_name text not null check (length(btrim(business_name)) between 2 and 120),
  website text check (length(website)<=240 and website ~ '^https?://'),
  scope text not null check (scope in ('town','radius','state','national')),
  city text check (length(btrim(city)) between 1 and 80),
  state text check (state in ('AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY')),
  radius_miles smallint check (radius_miles in (10,25,50,100,150)),
  starts_on date not null, ends_on date not null,
  budget text not null check (budget in ('undecided','under_50','50_249','250_999','1000_plus')),
  notes text not null default '' check (length(notes)<=1000),
  status text not null default 'submitted' check (status in ('submitted','reviewing','closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  check (ends_on>=starts_on and ends_on-starts_on<=89),
  check ((scope='national' and state is null and city is null and radius_miles is null)
    or (scope='state' and state is not null and city is null and radius_miles is null)
    or (scope='town' and state is not null and city is not null and radius_miles is null)
    or (scope='radius' and state is not null and city is not null and radius_miles is not null))
);
create index business_advertising_inquiries_owner_idx on public.business_advertising_inquiries(owner_user_id, created_at desc, id);
create index business_advertising_inquiries_queue_idx on public.business_advertising_inquiries(status, created_at, id);
alter table public.business_advertising_inquiries enable row level security;
revoke all on public.business_advertising_inquiries from public, anon, authenticated;
grant select, insert on public.business_advertising_inquiries to service_role;
grant update (status,updated_at,reviewed_by) on public.business_advertising_inquiries to service_role;
-- Invoker-only, server service-role access; account identity/email are verified again
-- by the API and not supplied by the browser. One account cannot create a queue flood.
create function public.submit_business_advertising_inquiry(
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
  insert into public.business_advertising_inquiries(id,owner_user_id,contact_email,business_name,website,scope,city,state,radius_miles,starts_on,ends_on,budget,notes)
  values(p_id,p_owner,p_email,p_details->>'business_name',p_details->>'website',p_details->>'scope',p_details->>'city',p_details->>'state',
    (p_details->>'radius_miles')::smallint,(p_details->>'starts_on')::date,(p_details->>'ends_on')::date,p_details->>'budget',p_details->>'notes');
  return p_id;
end;
$$;
revoke all on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb) to service_role;
commit;
