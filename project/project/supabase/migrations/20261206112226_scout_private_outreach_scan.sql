-- Remember which listings did not produce a new verified contact so the pilot can advance.
create table scout_private.outreach_scan (
  listing_id text primary key check (listing_id ~ '^(node|way|relation)-[0-9]{1,20}$'),
  town_slug text not null check (town_slug ~ '^[a-z0-9]+(-[a-z0-9]+)+$'),
  disposition text not null check (disposition in ('no_verified_contact','duplicate','not_eligible')),
  checked_at timestamptz not null default now()
);
alter table scout_private.outreach_scan enable row level security;
revoke all on table scout_private.outreach_scan from public, anon, authenticated, service_role;
create index scout_outreach_scan_town_idx on scout_private.outreach_scan (town_slug, listing_id);
comment on table scout_private.outreach_scan is
  'Draft pilot source records checked without an eligible new contact; no private contact data.';
