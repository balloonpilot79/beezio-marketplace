-- Reserve at most one transactional entry confirmation per person and contest.
-- Reservation is durable and made before contacting the email provider.
-- Existing tickets and odds are not changed and no emails are backfilled.
create table if not exists public.beezio_giveaway_entry_confirmations (
  campaign_start timestamptz not null,
  user_id uuid not null references public.beezio_giveaway_eligibility(user_id),
  ticket_id bigint not null references public.beezio_giveaway_tickets(id),
  reserved_at timestamptz not null default now(),
  status text not null default 'reserved' check (status in ('reserved','accepted','not_confirmed')),
  provider_reference text,
  primary key (campaign_start, user_id)
);
alter table public.beezio_giveaway_entry_confirmations enable row level security;
revoke all on public.beezio_giveaway_entry_confirmations from public, anon, authenticated;
grant select, insert, update on public.beezio_giveaway_entry_confirmations to service_role;

create or replace function public.beezio_giveaway_reserve_entry_confirmation(
  p_user uuid, p_ticket bigint, p_start timestamptz
) returns boolean language plpgsql set search_path='' as $$
begin
  insert into public.beezio_giveaway_entry_confirmations(campaign_start,user_id,ticket_id)
  select c.starts_at,p_user,p_ticket
  from public.beezio_giveaway_campaign c
  where c.id='discover-local' and c.starts_at=p_start
    and p_ticket=(
      select t.id from public.beezio_giveaway_tickets t
      where t.user_id=p_user and t.created_at>=c.starts_at and t.created_at<c.ends_at
      order by t.id limit 1
    )
  on conflict (campaign_start,user_id) do nothing;
  return found;
end $$;
revoke execute on function public.beezio_giveaway_reserve_entry_confirmation(uuid,bigint,timestamptz) from public,anon,authenticated;
grant execute on function public.beezio_giveaway_reserve_entry_confirmation(uuid,bigint,timestamptz) to service_role;
