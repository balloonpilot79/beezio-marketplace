begin;
-- Forward-only correction: Supabase may grant table ALL to service_role via
-- default privileges when the table is created. A subsequent column UPDATE
-- grant is additive, not restrictive. Reset object-level grants explicitly.
-- Do not change global default privileges, role memberships, or other tables.
revoke all privileges on table public.business_advertising_inquiries
  from public, anon, authenticated, service_role;
-- Explicitly remove any existing direct column grants as well. The only
-- approved UPDATE columns are restored below; no owner/terms edits.
revoke all privileges (
  id,owner_user_id,contact_email,business_name,website,scope,city,state,
  radius_miles,starts_on,ends_on,budget,notes,status,created_at,updated_at,
  reviewed_by,package_key,repeat_interest
) on table public.business_advertising_inquiries
  from public, anon, authenticated, service_role;
grant select, insert on table public.business_advertising_inquiries to service_role;
grant update (status,updated_at,reviewed_by) on table public.business_advertising_inquiries to service_role;

-- The function is SECURITY INVOKER, and the existing API verifies owner and
-- active roles. Restore only service-role execution, no public/direct client
-- invocation or change to business entitlements.
revoke all privileges on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb) to service_role;
commit;
