-- Independent of the national giveaway. No payment or drawing is triggered here.
create table public.business_giveaway_claims (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null unique references public.profiles(id) on delete restrict,
  business_name text not null,
  store_slug text not null,
  town_key text not null,
  city text not null,
  state text not null,
  prize_cents integer not null check (prize_cents between 2500 and 999999),
  requested_end date not null,
  image_path text not null unique,
  claimed_at timestamptz not null default now()
);
create index business_giveaway_claims_town_idx on public.business_giveaway_claims(town_key);
create index business_giveaway_claims_newest_idx on public.business_giveaway_claims(claimed_at desc, id desc);
alter table public.business_giveaway_claims enable row level security;
revoke all on public.business_giveaway_claims from public, anon, authenticated;
grant select, insert on public.business_giveaway_claims to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-giveaway-artwork','business-giveaway-artwork',false,1048576,
        array['image/jpeg','image/png','image/webp']);

create function public.claim_business_giveaway(owner_id uuid, gift_cents integer, gift_end date, artwork text)
returns text language plpgsql set search_path = '' as $$
declare store record; town text; city_name text; state_code text;
begin
  perform pg_catalog.pg_advisory_xact_lock(71391, pg_catalog.hashtext(owner_id::text));
  if exists (select 1 from public.business_giveaway_claims where seller_id=owner_id) then return 'already'; end if;
  select subdomain, store_name, layout_config->'business_directory' as directory into store
    from public.store_settings where seller_id=owner_id;
  if not found or nullif(trim(store.store_name),'') is null or nullif(trim(store.subdomain),'') is null
      or (store.directory->>'enabled') is distinct from 'true' then return 'profile'; end if;
  city_name := trim(store.directory->>'city');
  state_code := upper(trim(store.directory->>'state'));
  if city_name is null or city_name = '' or state_code is null or state_code !~ '^[A-Z]{2}$' then return 'profile'; end if;
  town := state_code || ':' || regexp_replace(lower(city_name), '[^[:alnum:]]+', '', 'g');
  if length(town) <= 3 then return 'profile'; end if;
  if clock_timestamp() >= timestamptz '2027-02-01 06:00:00+00' then return 'closed'; end if;
  if gift_end is null or gift_end <= (clock_timestamp() at time zone 'America/Chicago')::date
      or gift_cents is null or gift_cents not between 2500 and 999999 or artwork is null
      or split_part(artwork,'/',1) <> owner_id::text then return 'invalid'; end if;
  insert into public.business_giveaway_claims(seller_id,business_name,store_slug,town_key,city,state,prize_cents,requested_end,image_path)
  values(owner_id,store.store_name,store.subdomain,town,city_name,state_code,gift_cents,gift_end,artwork);
  return 'claimed';
end $$;
revoke all on function public.claim_business_giveaway(uuid,integer,date,text) from public, anon, authenticated;
grant execute on function public.claim_business_giveaway(uuid,integer,date,text) to service_role;
