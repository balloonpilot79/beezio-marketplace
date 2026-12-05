-- Queue verified users once. Existing callbacks can process a job immediately,
-- and the scheduled worker drains missed and failed attempts.
create schema if not exists beezio_internal;
revoke all on schema beezio_internal from public, anon, authenticated;

create table public.signup_welcome_jobs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  next_attempt_at timestamptz default now(),
  attempts integer not null default 0,
  first_attempt_at timestamptz,
  ambiguous_delivery boolean not null default false,
  lease_id uuid,
  recipient_email text,
  recipient_type text,
  recipient_name text,
  sent_at timestamptz,
  provider_id text,
  last_error text,
  needs_review boolean not null default false
);

alter table public.signup_welcome_jobs enable row level security;
revoke all on public.signup_welcome_jobs from public, anon, authenticated;
grant select, update on public.signup_welcome_jobs to service_role;
create index signup_welcome_jobs_due on public.signup_welcome_jobs (next_attempt_at)
  where next_attempt_at is not null;

create function beezio_internal.enqueue_signup_welcome()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and new.email is not null
      and new.created_at >= '2026-11-13T00:00:00Z'::timestamptz
      and not coalesce(new.raw_app_meta_data ?| array['business_welcome_sent_at', 'shopper_welcome_sent_at'], false) then
    insert into public.signup_welcome_jobs (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke all on function beezio_internal.enqueue_signup_welcome() from public, anon, authenticated;
create trigger beezio_enqueue_signup_welcome
after insert or update of email_confirmed_at on auth.users
for each row execute function beezio_internal.enqueue_signup_welcome();

-- Reconcile both historical sources before enqueuing any missed welcomes.
insert into public.signup_welcome_jobs (user_id)
select u.id from auth.users u
where u.created_at >= '2026-11-13T00:00:00Z'::timestamptz
  and u.email_confirmed_at is not null and u.email is not null
  and not coalesce(u.raw_app_meta_data ?| array['business_welcome_sent_at', 'shopper_welcome_sent_at'], false)
  and not exists (
    select 1 from public.email_notifications n
    where n.notification_type = 'business_welcome' and n.status = 'sent'
      and n.email_data->>'user_id' = u.id::text
  )
on conflict do nothing;

create function public.claim_signup_welcomes(p_user_id uuid default null, p_limit integer default 10)
returns setof public.signup_welcome_jobs
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as materialized (
    select j.user_id
    from public.signup_welcome_jobs j
    where j.next_attempt_at <= now()
      and (p_user_id is null or j.user_id = p_user_id)
    order by j.next_attempt_at, j.user_id
    limit least(greatest(coalesce(p_limit, 10), 1), 10)
    for update skip locked
  ), eligible as (
    select d.user_id, u.email,
      coalesce(nullif(left(btrim(u.raw_user_meta_data->>'full_name'), 200), ''), 'there') as full_name,
      coalesce(r.business_role,
        case when u.raw_user_meta_data->>'account_type' = 'business' then 'seller'
             when u.raw_user_meta_data->>'account_type' = 'buyer' or r.is_buyer
               or u.email_confirmed_at <= now() - interval '2 minutes' then 'buyer'
        end) as recipient_type,
      coalesce(u.raw_app_meta_data ?| array['business_welcome_sent_at', 'shopper_welcome_sent_at'], false)
        or exists (select 1 from public.email_notifications n
                   where n.notification_type = 'business_welcome' and n.status = 'sent'
                     and n.email_data->>'user_id' = u.id::text) as was_sent
    from due d
    join auth.users u on u.id = d.user_id and u.email_confirmed_at is not null
    cross join lateral (
      select case
        when bool_or(ur.role = 'seller') then 'seller'
        when bool_or(ur.role = 'affiliate' or ur.role::text = 'partner') then 'affiliate'
        when bool_or(ur.role = 'influencer' or ur.role::text = 'ambassador') then 'influencer'
        end as business_role,
        bool_or(ur.role = 'buyer') as is_buyer
      from public.user_roles ur where ur.user_id = u.id and ur.is_active
    ) r
  ), states as (
    select e.*, j.recipient_email is not null and j.recipient_email is distinct from e.email
      or coalesce(j.first_attempt_at <= now() - interval '23 hours', false) as needs_review
    from eligible e join public.signup_welcome_jobs j using (user_id)
  ), claimed as (
    update public.signup_welcome_jobs j
    set next_attempt_at = case
          when s.was_sent or s.needs_review or s.email is null then null
          else now() + interval '2 minutes'
        end,
        sent_at = case when s.was_sent then now() else j.sent_at end,
        needs_review = not s.was_sent and s.needs_review,
        last_error = case when not s.was_sent and s.needs_review then 'delivery_requires_review' else j.last_error end,
        lease_id = case when not s.was_sent and not s.needs_review and s.email is not null
                          and coalesce(j.recipient_type, s.recipient_type) is not null then gen_random_uuid() end,
        ambiguous_delivery = j.ambiguous_delivery or j.lease_id is not null,
        recipient_email = case when coalesce(j.recipient_type, s.recipient_type) is not null
                               then coalesce(j.recipient_email, s.email) end,
        recipient_name = coalesce(j.recipient_name, s.full_name),
        recipient_type = coalesce(j.recipient_type, s.recipient_type),
        attempts = j.attempts + case when not s.was_sent and not s.needs_review and s.email is not null
                          and coalesce(j.recipient_type, s.recipient_type) is not null then 1 else 0 end,
        first_attempt_at = case when not s.was_sent and not s.needs_review and s.email is not null
                          and coalesce(j.recipient_type, s.recipient_type) is not null
                          then coalesce(j.first_attempt_at, now()) else j.first_attempt_at end
    from states s where j.user_id = s.user_id returning j.*
  )
  select * from claimed where claimed.lease_id is not null;
end;
$$;

create function public.finish_signup_welcome(
  p_user_id uuid, p_lease_id uuid, p_provider_id text, p_error text, p_subject text, p_version integer, p_ambiguous boolean
)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare job public.signup_welcome_jobs;
begin
  update public.signup_welcome_jobs
  set sent_at = case when p_error is null then now() end,
      provider_id = p_provider_id, last_error = p_error, lease_id = null,
      ambiguous_delivery = ambiguous_delivery or p_ambiguous,
      first_attempt_at = case when p_error is null or ambiguous_delivery or p_ambiguous
                              then first_attempt_at end,
      next_attempt_at = case when p_error is not null then
        now() + make_interval(mins => least(240, 5 * (2 ^ least(attempts - 1, 6))::integer))
      end
  where user_id = p_user_id and lease_id = p_lease_id
  returning * into job;

  if not found then return false; end if;
  insert into public.email_notifications
    (recipient_email, recipient_type, notification_type, status, sent_at, error_message, email_data)
  values (job.recipient_email, job.recipient_type, 'business_welcome',
    case when p_error is null then 'sent' else 'failed' end,
    job.sent_at, p_error,
    jsonb_build_object('user_id', job.user_id, 'subject', p_subject, 'version', p_version,
      'audience', case when job.recipient_type = 'buyer' then 'shopper' else 'business' end,
      'provider', 'resend', 'provider_id', p_provider_id));
  return true;
end;
$$;

revoke all on function public.claim_signup_welcomes(uuid, integer) from public, anon, authenticated;
revoke all on function public.finish_signup_welcome(uuid, uuid, text, text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.claim_signup_welcomes(uuid, integer) to service_role;
grant execute on function public.finish_signup_welcome(uuid, uuid, text, text, text, integer, boolean) to service_role;
