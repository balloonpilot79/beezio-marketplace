create table public.local_newsletter_subscriptions (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and length(email) <= 254),
  user_id uuid references auth.users(id) on delete cascade,
  zip text check (zip ~ '^[0-9]{5}$'),
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  opt_out_token uuid not null unique default gen_random_uuid(),
  pending_zip text check (pending_zip ~ '^[0-9]{5}$'),
  confirmation_token uuid unique,
  confirmation_requested_at timestamptz
);
create index local_newsletter_active_zip on public.local_newsletter_subscriptions (zip)
  where confirmed_at is not null and unsubscribed_at is null;
create index local_newsletter_user on public.local_newsletter_subscriptions (user_id) where user_id is not null;

create table public.local_newsletter_rate_limits (
  scope text not null,
  hour_start timestamptz not null,
  requests integer not null default 1,
  primary key (scope, hour_start)
);

create table public.local_newsletter_deliveries (
  subscription_id uuid not null references public.local_newsletter_subscriptions(id) on delete cascade,
  edition_day date not null,
  attempted_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (subscription_id, edition_day)
);

alter table public.local_newsletter_subscriptions enable row level security;
alter table public.local_newsletter_rate_limits enable row level security;
alter table public.local_newsletter_deliveries enable row level security;
revoke all on public.local_newsletter_subscriptions, public.local_newsletter_rate_limits, public.local_newsletter_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.local_newsletter_subscriptions, public.local_newsletter_rate_limits, public.local_newsletter_deliveries to service_role;

alter table public.business_events add column newsletter_published_at timestamptz;

create function public.record_event_newsletter_publication() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'published' then
    if tg_op = 'INSERT' then
      new.newsletter_published_at := now();
    else
      new.newsletter_published_at := coalesce(old.newsletter_published_at, now());
    end if;
  elsif tg_op = 'UPDATE' then
    new.newsletter_published_at := old.newsletter_published_at;
  else
    new.newsletter_published_at := null;
  end if;
  return new;
end;
$$;
create trigger record_event_newsletter_publication
before insert or update on public.business_events
for each row execute function public.record_event_newsletter_publication();

create function public.record_signup_local_newsletter() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  local_zip text := left(btrim(new.raw_user_meta_data->>'zip_code'), 5);
begin
  if new.email_confirmed_at is null or new.email is null
    or (new.raw_user_meta_data->'local_newsletter_opt_in') is distinct from 'true'::jsonb
    or local_zip is null or local_zip !~ '^[0-9]{5}$' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then return new; end if;

  insert into public.local_newsletter_subscriptions as s (email, user_id, zip, confirmed_at)
  values (lower(btrim(new.email)), new.id, local_zip, now())
  on conflict (email) do update
    set user_id = excluded.user_id, zip = excluded.zip, confirmed_at = excluded.confirmed_at,
        pending_zip = null, confirmation_token = null
    where s.unsubscribed_at is null and (s.user_id is null or s.user_id = excluded.user_id);
  return new;
exception when others then
  -- Newsletter delivery is optional. Account verification must remain available.
  raise warning 'Local newsletter signup hook failed with SQLSTATE %', sqlstate;
  return new;
end;
$$;
create trigger record_signup_local_newsletter
after insert or update of email_confirmed_at on auth.users
for each row execute function public.record_signup_local_newsletter();

create function public.request_guest_local_newsletter(p_email text, p_zip text, p_scope text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  hour_bucket timestamptz := date_trunc('hour', now());
  attempts integer;
  token uuid;
begin
  delete from public.local_newsletter_rate_limits where hour_start < hour_bucket - interval '1 day';
  insert into public.local_newsletter_rate_limits as limits (scope, hour_start)
    values (p_scope, hour_bucket)
    on conflict (scope, hour_start) do update set requests = limits.requests + 1
    where limits.requests < 5 returning requests into attempts;
  if attempts is null then return null; end if;

  insert into public.local_newsletter_rate_limits as limits (scope, hour_start)
    values ('all-visitors', hour_bucket)
    on conflict (scope, hour_start) do update set requests = limits.requests + 1
    where limits.requests < 50 returning requests into attempts;
  if attempts is null then return null; end if;

  insert into public.local_newsletter_subscriptions as s
    (email, pending_zip, confirmation_token, confirmation_requested_at)
    values (p_email, p_zip, gen_random_uuid(), now())
  on conflict (email) do update
    set pending_zip = excluded.pending_zip, confirmation_token = excluded.confirmation_token,
        confirmation_requested_at = excluded.confirmation_requested_at
    where (s.confirmation_requested_at is null or s.confirmation_requested_at < now() - interval '20 minutes')
      and (s.confirmed_at is null or s.unsubscribed_at is not null or s.zip is distinct from excluded.pending_zip)
  returning confirmation_token into token;
  return token;
end;
$$;

create function public.confirm_guest_local_newsletter(p_token uuid)
returns boolean language sql security invoker set search_path = '' as $$
  with confirmed as (
    update public.local_newsletter_subscriptions
    set zip = pending_zip, confirmed_at = now(), unsubscribed_at = null,
        pending_zip = null, confirmation_token = null
    where confirmation_token = p_token and pending_zip is not null
      and confirmation_requested_at > now() - interval '24 hours'
    returning id
  ) select exists (select 1 from confirmed);
$$;

create function public.claim_local_newsletter_recipients(p_ids uuid[], p_day date)
returns table (id uuid, email text, zip text, opt_out_token uuid)
language sql security definer set search_path = '' as $$
  with eligible as (
    select s.id, s.email, s.zip, s.opt_out_token
    from public.local_newsletter_subscriptions s
    where s.id = any(p_ids) and s.confirmed_at is not null and s.unsubscribed_at is null and s.zip is not null
      and (s.user_id is null or exists (
        select 1 from auth.users u where u.id = s.user_id
          and u.email_confirmed_at is not null and lower(u.email) = s.email
      ))
      and not exists (select 1 from public.local_newsletter_deliveries d
        where d.subscription_id = s.id and d.attempted_at > now() - interval '23 hours')
    for update
  ), claimed as (
    insert into public.local_newsletter_deliveries (subscription_id, edition_day)
    select e.id, p_day from eligible e
    on conflict do nothing returning subscription_id
  )
  select e.id, e.email, e.zip, e.opt_out_token
  from eligible e join claimed c on c.subscription_id = e.id;
$$;

revoke all on function public.record_event_newsletter_publication(), public.record_signup_local_newsletter(),
  public.request_guest_local_newsletter(text, text, text), public.confirm_guest_local_newsletter(uuid),
  public.claim_local_newsletter_recipients(uuid[], date) from public, anon, authenticated;
grant execute on function public.request_guest_local_newsletter(text, text, text),
  public.confirm_guest_local_newsletter(uuid), public.claim_local_newsletter_recipients(uuid[], date) to service_role;
