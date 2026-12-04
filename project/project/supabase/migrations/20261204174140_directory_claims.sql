create table public.directory_crm_businesses (
  id uuid primary key default gen_random_uuid(),
  source_id text not null unique check (source_id ~ '^(node|way|relation)-[0-9]{1,20}$'),
  market text not null,
  listing jsonb not null,
  owner_profile_id uuid references public.profiles(id) on delete set null,
  store_id uuid references public.store_settings(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.directory_business_claims (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.directory_crm_businesses(id) on delete cascade,
  claimant_id uuid not null references auth.users(id) on delete cascade,
  contact_email text not null,
  verification_details text not null check (length(verification_details) between 12 and 1500),
  requested_plan text not null check (requested_plan in ('free','growth','dominance')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, claimant_id)
);
create index directory_business_claims_claimant_idx on public.directory_business_claims(claimant_id, created_at desc);
create index directory_business_claims_review_idx on public.directory_business_claims(status, created_at);
create unique index directory_business_claims_winner_idx on public.directory_business_claims(business_id) where status = 'approved';

create table public.directory_memberships (
  owner_profile_id uuid primary key references public.profiles(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan text not null default 'free' check (plan in ('free','growth','dominance')),
  stripe_status text,
  checkout_id uuid,
  checkout_plan text check (checkout_plan in ('growth','dominance')),
  checkout_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.directory_crm_businesses enable row level security;
alter table public.directory_business_claims enable row level security;
alter table public.directory_memberships enable row level security;
revoke all on public.directory_crm_businesses, public.directory_business_claims, public.directory_memberships from public, anon, authenticated;
grant select, insert, update, delete on public.directory_crm_businesses, public.directory_business_claims, public.directory_memberships to service_role;

create function public.submit_directory_business_claim(
  claimant uuid, email text, external_id text, market_slug text, snapshot jsonb, details text, selected_plan text
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  business public.directory_crm_businesses;
  claim_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(claimant::text, 8751));
  select c.id into claim_id from public.directory_business_claims c
    join public.directory_crm_businesses b on b.id = c.business_id
    where b.source_id = external_id and c.claimant_id = claimant;
  if claim_id is not null then return claim_id; end if;
  if (select count(*) from public.directory_business_claims c
      where c.claimant_id = claimant and c.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Daily claim limit reached' using errcode = 'P0001';
  end if;

  insert into public.directory_crm_businesses(source_id, market, listing)
    values (external_id, market_slug, snapshot) on conflict (source_id) do nothing;
  select * into strict business from public.directory_crm_businesses
    where source_id = external_id for update;
  if business.owner_profile_id is not null then
    raise exception 'This listing has already been claimed' using errcode = 'P0001';
  end if;
  insert into public.directory_business_claims(business_id, claimant_id, contact_email, verification_details, requested_plan)
    values (business.id, claimant, email, details, selected_plan) returning id into claim_id;
  return claim_id;
end;
$$;

create function public.review_directory_business_claim(claim uuid, reviewer uuid, approve boolean, note text)
returns text
language plpgsql set search_path = ''
as $$
declare
  source_business public.directory_crm_businesses;
  pending public.directory_business_claims;
  profile_id uuid;
  linked_store uuid;
begin
  if not exists (select 1 from public.user_roles r where r.user_id = reviewer and r.role = 'admin' and r.is_active) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if note is null or length(trim(note)) not between 12 and 1500 then
    raise exception 'Record how you verified the business or why you declined the claim' using errcode = 'P0001';
  end if;

  select * into strict source_business from public.directory_crm_businesses b
    where b.id = (select c.business_id from public.directory_business_claims c where c.id = claim) for update;
  select * into strict pending from public.directory_business_claims where id = claim for update;
  if pending.status <> 'pending' then return pending.status; end if;
  if approve then
    if source_business.owner_profile_id is not null then
      raise exception 'This listing already has an approved owner' using errcode = 'P0001';
    end if;
    select p.id into profile_id from public.profiles p where p.id = pending.claimant_id or p.user_id = pending.claimant_id
      order by (p.id = pending.claimant_id) desc limit 1;
    if profile_id is null then
      raise exception 'The claimant must complete Beezio profile setup first' using errcode = 'P0001';
    end if;

    insert into public.store_settings(seller_id, store_name, subdomain, layout_config)
      values (profile_id, source_business.listing->>'name',
        'biz-' || replace(source_business.id::text, '-', ''),
        jsonb_build_object('business_directory', source_business.listing->'directory'))
      on conflict (seller_id) do nothing;
    select id into strict linked_store from public.store_settings where seller_id = profile_id;
    insert into public.user_roles(user_id, role, is_active) values (pending.claimant_id, 'seller', true)
      on conflict (user_id, role) do update set is_active = true, updated_at = now();
    update public.directory_crm_businesses set owner_profile_id = profile_id, store_id = linked_store
      where id = source_business.id;
    update public.directory_business_claims set status = 'rejected', reviewed_by = reviewer,
      review_note = 'An independently verified owner was approved.', reviewed_at = now()
      where business_id = source_business.id and id <> claim and status = 'pending';
  end if;
  update public.directory_business_claims set status = case when approve then 'approved' else 'rejected' end,
    reviewed_by = reviewer, review_note = trim(note), reviewed_at = now() where id = claim;
  return case when approve then 'approved' else 'rejected' end;
end;
$$;

create function public.reserve_directory_checkout(owner uuid, selected_plan text)
returns public.directory_memberships
language plpgsql set search_path = ''
as $$
declare
  result public.directory_memberships;
begin
  insert into public.directory_memberships(owner_profile_id) values (owner) on conflict do nothing;
  select * into strict result from public.directory_memberships where owner_profile_id = owner for update;
  if result.stripe_subscription_id is not null then return result; end if;
  if result.checkout_expires_at > now() then
    if result.checkout_plan <> selected_plan then
      raise exception 'Finish your open Stripe checkout before starting a different plan' using errcode = 'P0001';
    end if;
    return result;
  end if;
  update public.directory_memberships set checkout_id = gen_random_uuid(), checkout_plan = selected_plan,
    checkout_expires_at = now() + interval '2 hours', updated_at = now()
    where owner_profile_id = owner returning * into result;
  return result;
end;
$$;

revoke all on function public.submit_directory_business_claim(uuid,text,text,text,jsonb,text,text),
  public.review_directory_business_claim(uuid,uuid,boolean,text), public.reserve_directory_checkout(uuid,text) from public, anon, authenticated;
grant execute on function public.submit_directory_business_claim(uuid,text,text,text,jsonb,text,text),
  public.review_directory_business_claim(uuid,uuid,boolean,text), public.reserve_directory_checkout(uuid,text) to service_role;
