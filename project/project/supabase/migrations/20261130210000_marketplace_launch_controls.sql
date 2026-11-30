create table public.ticket_seller_authorizations (
  seller_id uuid primary key references public.profiles(id) on delete cascade,
  business_name text not null check (length(trim(business_name)) between 2 and 160),
  authorization_scope text not null check (length(trim(authorization_scope)) between 3 and 500),
  verification_reference text not null check (length(trim(verification_reference)) between 3 and 500),
  expires_on date not null,
  active boolean not null default true,
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);

create table public.business_premium_features (
  feature_key text primary key check (feature_key in (
    'featured_business', 'promoted_product', 'promoted_service', 'featured_special',
    'advertising_local', 'advertising_state', 'advertising_national', 'storefront_design', 'business_analytics'
  )),
  proposed_price_cents integer check (proposed_price_cents between 1 and 10000000),
  ready_for_launch boolean not null default false check (not ready_for_launch or proposed_price_cents is not null),
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);

alter table public.ticket_seller_authorizations enable row level security;
alter table public.business_premium_features enable row level security;

revoke all on public.ticket_seller_authorizations, public.business_premium_features from public, anon, authenticated;
grant select, insert, update on public.ticket_seller_authorizations, public.business_premium_features to service_role;
