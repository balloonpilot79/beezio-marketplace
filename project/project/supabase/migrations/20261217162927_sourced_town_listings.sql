-- Editorial cards are not owner inventory, reservations, or payments.
begin;
create table public.sourced_town_listings (
  id uuid primary key default gen_random_uuid(),
  town text not null check (town = trim(town) and char_length(town) between 1 and 100),
  state text not null check (state ~ '^[A-Z]{2}$'),
  category text not null check (category in ('homes','vehicles','rentals','stays')),
  title text not null check (title = trim(title) and char_length(title) between 3 and 160),
  price_cents integer check (price_cents >= 0),
  price_unit text check (price_unit is null or price_unit in ('total','per month','per night','per week')),
  beds smallint check (beds between 0 and 100),
  baths numeric(4,1) check (baths between 0 and 100),
  model_year smallint check (model_year between 1886 and 2100),
  make text check (make is null or char_length(make) between 1 and 80),
  model text check (model is null or char_length(model) between 1 and 80),
  source_name text not null check (char_length(trim(source_name)) between 2 and 100),
  source_url text not null check (char_length(source_url) <= 1500 and source_url ~ '^https://[A-Za-z0-9.-]+/[^[:space:]]*$'),
  checked_on date not null,
  expires_on date generated always as (checked_on + 14) stored,
  photo_url text check (photo_url is null or (char_length(photo_url) <= 1500 and (photo_url ~ '^https://[A-Za-z0-9.-]+/[^[:space:]]*$' or photo_url ~ '^/[a-zA-Z0-9][a-zA-Z0-9/_\.-]+$'))),
  photo_credit text check (photo_credit is null or char_length(trim(photo_credit)) between 3 and 250),
  photo_rights_url text check (photo_rights_url is null or (char_length(photo_rights_url) <= 1500 and photo_rights_url ~ '^https://[A-Za-z0-9.-]+/[^[:space:]]*$')),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  check ((price_cents is null) = (price_unit is null)),
  check (category = 'vehicles' or (model_year is null and make is null and model is null)),
  check (category in ('homes','rentals') or (beds is null and baths is null)),
  check ((photo_url is null and photo_credit is null and photo_rights_url is null)
    or (photo_url is not null and photo_credit is not null and photo_rights_url is not null))
);
create unique index sourced_town_source_unique on public.sourced_town_listings (
  lower(town), state, regexp_replace(split_part(source_url,'#',1),'/$','')
);
create index sourced_town_public_city on public.sourced_town_listings (lower(town),state,expires_on) where published;

create function public.sourced_town_checked_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.checked_on > current_date then raise exception 'Date checked cannot be in the future.'; end if;
  if new.published and new.checked_on + 14 <= current_date then
    raise exception 'Recheck the source before publishing an expired card.';
  end if;
  return new;
end;
$$;
create trigger sourced_town_checked_before_write before insert or update on public.sourced_town_listings
  for each row execute function public.sourced_town_checked_guard();
alter table public.sourced_town_listings enable row level security;
revoke all on public.sourced_town_listings from public, anon, authenticated;
grant select, insert, update, delete on public.sourced_town_listings to authenticated;
create policy sourced_town_admin on public.sourced_town_listings for all to authenticated
  using ((select public.classified_is_role(array['admin'])))
  with check ((select public.classified_is_role(array['admin'])));

create function public.public_sourced_town_listings(town_name text, state_code text)
returns table (id uuid, category text, title text, price_cents integer, price_unit text, beds smallint,
  baths numeric, model_year smallint, make text, model text, source_name text, source_url text,
  checked_on date, photo_url text, photo_credit text, photo_rights_url text)
language sql stable security definer set search_path = '' as $$
  select l.id,l.category,l.title,l.price_cents,l.price_unit,l.beds,l.baths,l.model_year,l.make,l.model,
    l.source_name,l.source_url,l.checked_on,l.photo_url,l.photo_credit,l.photo_rights_url
  from public.sourced_town_listings l
  where l.published and l.checked_on <= current_date and l.expires_on > current_date
    and lower(l.town) = lower(trim(town_name)) and l.state = upper(trim(state_code))
  order by l.checked_on desc,l.created_at desc,l.id limit 80
$$;
revoke all on function public.public_sourced_town_listings(text,text) from public;
grant execute on function public.public_sourced_town_listings(text,text) to anon, authenticated;

create table public.sourced_town_listing_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.sourced_town_listings on delete cascade,
  requester_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('claim','remove')),
  note text not null check (char_length(trim(note)) between 5 and 1200),
  created_at timestamptz not null default now(),
  resolved boolean not null default false
);
create unique index sourced_town_one_open_request on public.sourced_town_listing_requests (listing_id,requester_id,kind) where not resolved;
create index sourced_town_request_rate on public.sourced_town_listing_requests (requester_id,created_at);
alter table public.sourced_town_listing_requests enable row level security;
revoke all on public.sourced_town_listing_requests from public, anon, authenticated;
grant select, update(resolved) on public.sourced_town_listing_requests to authenticated;
create policy sourced_requests_read on public.sourced_town_listing_requests for select to authenticated
  using ((select public.classified_is_role(array['admin'])));
create policy sourced_requests_moderate on public.sourced_town_listing_requests for update to authenticated
  using ((select public.classified_is_role(array['admin']))) with check ((select public.classified_is_role(array['admin'])));
create function public.request_sourced_town_listing(listing uuid, action text, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare requester uuid := auth.uid();
begin
  if requester is null or not exists (select 1 from auth.users u where u.id = requester and u.email_confirmed_at is not null)
    then raise exception 'Sign in with a verified email to submit a request.'; end if;
  if action is null or action not in ('claim','remove') or reason is null or char_length(trim(reason)) not between 5 and 1200
    then raise exception 'Enter a short explanation for your request.'; end if;
  if not exists (select 1 from public.sourced_town_listings l where l.id = listing and l.published and l.expires_on > current_date)
    then raise exception 'This listing is no longer available.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(requester::text, 612171626));
  if (select count(*) from public.sourced_town_listing_requests r
      where r.requester_id = requester and r.created_at > now() - interval '1 day') >= 10
    then raise exception 'Too many requests today. Try again tomorrow.'; end if;
  insert into public.sourced_town_listing_requests (listing_id,requester_id,kind,note)
  values (listing,requester,action,trim(reason))
  on conflict (listing_id,requester_id,kind) where not resolved do nothing;
end;
$$;
revoke all on function public.request_sourced_town_listing(uuid,text,text) from public;
grant execute on function public.request_sourced_town_listing(uuid,text,text) to authenticated;
commit;
