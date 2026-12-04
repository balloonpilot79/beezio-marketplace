alter table public.directory_memberships
  add column paypal_subscription_id text unique,
  add column paypal_status text,
  add column paypal_status_at timestamptz;

create unique index directory_memberships_checkout_idx
  on public.directory_memberships(checkout_id) where checkout_id is not null;

create or replace function public.reserve_directory_checkout(owner uuid, selected_plan text)
returns public.directory_memberships
language plpgsql set search_path = ''
as $$
declare
  result public.directory_memberships;
begin
  insert into public.directory_memberships(owner_profile_id) values (owner) on conflict do nothing;
  select * into strict result from public.directory_memberships where owner_profile_id = owner for update;
  if result.stripe_subscription_id is not null then
    raise exception 'Contact Beezio support to switch your existing directory subscription' using errcode = 'P0001';
  end if;
  if result.checkout_id is not null then
    if result.checkout_plan <> selected_plan then
      raise exception 'Finish your open PayPal checkout before starting a different plan' using errcode = 'P0001';
    end if;
    return result;
  end if;
  update public.directory_memberships set checkout_id = gen_random_uuid(), checkout_plan = selected_plan,
    checkout_expires_at = now() + interval '2 hours', paypal_status_at = null, paypal_status = null, updated_at = now()
    where owner_profile_id = owner returning * into result;
  return result;
end;
$$;

-- Any unused reservation created by the previous checkout provider can be recreated on PayPal.
update public.directory_memberships set checkout_id = null, checkout_plan = null, checkout_expires_at = null
  where stripe_subscription_id is null;

create policy "Directory publisher updates rollout checkpoint"
on storage.objects for update to authenticated
using (
  bucket_id = 'directory-source' and name = 'rollout/v1/checkpoint.json'
  and (select auth.jwt() -> 'app_metadata' ->> 'directory_publisher') = 'true'
)
with check (
  bucket_id = 'directory-source' and name = 'rollout/v1/checkpoint.json'
  and (select auth.jwt() -> 'app_metadata' ->> 'directory_publisher') = 'true'
);
