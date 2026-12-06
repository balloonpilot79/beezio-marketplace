-- Private Scout draft review queue; no mailbox, sender, or public API.
create schema scout_private;
revoke all on schema scout_private from public, anon, authenticated, service_role;
create table scout_private.outreach_queue (
  listing_id text primary key check (listing_id ~ '^(node|way|relation)-[0-9]{1,20}$'),
  town_slug text not null check (town_slug ~ '^[a-z0-9]+(-[a-z0-9]+)+$'),
  business_name text not null check (char_length(btrim(business_name)) between 1 and 250),
  channel text not null check (channel in ('email','facebook')),
  destination text not null check (
    (channel = 'email' and destination ~ '^[^[:space:]@]+@[^[:space:]@.]+([.][^[:space:]@.]+)+$') or
    (channel = 'facebook' and destination ~* '^https://(www[.]|m[.])?facebook[.]com/([a-z0-9._-]+|pages/[a-z0-9._-]+/[0-9]+|profile[.]php[?]id=[0-9]+)/?$')
  ),
  contact_key text generated always as (
    case when channel = 'email' then lower(destination)
    else regexp_replace(
      regexp_replace(lower(destination), '^https://(www[.]|m[.])?facebook[.]com/', ''),
      '/$', '')
    end
  ) stored,
  verification_url text not null check (verification_url ~ '^https://[^[:space:]]+$'),
  town_url text not null check (town_url ~ '^https://beezio[.]co/[^[:space:]]+$'),
  subject text,
  draft text not null check (char_length(btrim(draft)) between 1 and 3000 and right(btrim(draft), char_length(town_url)) = town_url),
  queued_at timestamptz not null default now(),
  review_batch text check (review_batch ~ '^daytona-[0-9]{8}(-[a-z0-9-]+)?$'),
  presented_at timestamptz,
  unique (channel, contact_key),
  check (presented_at is null or review_batch is not null),
  check ((channel = 'email' and char_length(btrim(subject)) between 1 and 250 and subject is not null) or (channel = 'facebook' and subject is null))
);
alter table scout_private.outreach_queue enable row level security;
revoke all on table scout_private.outreach_queue from public, anon, authenticated, service_role;
create index scout_outreach_pending_idx on scout_private.outreach_queue (town_slug, queued_at, listing_id)
  where presented_at is null;
comment on table scout_private.outreach_queue is
  'Private draft-only ledger. Presented means shown to Jason for review, not approved or sent.';
