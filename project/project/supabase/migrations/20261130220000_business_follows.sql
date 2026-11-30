create table public.business_follows (
  shopper_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  followed_at timestamptz not null default now(),
  primary key (shopper_id, seller_id)
);

alter table public.business_follows enable row level security;
revoke all on public.business_follows from public, anon, authenticated;
grant select, insert, delete on public.business_follows to service_role;
