-- Ordinary share analytics are separate from drawing entries and referrals.
create table if not exists public.beezio_local_share_activity (
 event_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 target_id text not null check (length(target_id) between 1 and 180),
 market text not null check (length(market) between 4 and 100),
 completion text not null check (completion in ('native_share','copy_link')),
 created_at timestamptz not null default now()
);
create index if not exists beezio_local_share_activity_user_time on public.beezio_local_share_activity(user_id,created_at desc);
alter table public.beezio_local_share_activity enable row level security;
revoke all on public.beezio_local_share_activity from public,anon,authenticated;
grant select,insert on public.beezio_local_share_activity to service_role;
