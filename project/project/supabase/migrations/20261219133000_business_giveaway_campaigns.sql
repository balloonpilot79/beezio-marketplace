-- Separate local campaigns. No reads or writes to national giveaway tables.
create table public.business_giveaway_campaigns (
 claim_id uuid primary key references public.business_giveaway_claims(id) on delete restrict,
 rules text not null check (length(trim(rules)) between 80 and 12000),
 starts_at timestamptz not null,
 ends_at timestamptz not null check (ends_at > starts_at),
 approved_by uuid not null,
 drawn_at timestamptz,
 winner_entry_id uuid,
 entry_count integer,
 notified_at timestamptz,
 fulfilled_at timestamptz,
 fulfillment_ref text,
 constraint giveaway_draw_complete check ((drawn_at is null and entry_count is null and winner_entry_id is null) or
   (drawn_at >= ends_at and entry_count >= 0 and ((entry_count = 0 and winner_entry_id is null) or (entry_count > 0 and winner_entry_id is not null)))),
 constraint business_giveaway_notice_order check (notified_at is null or (winner_entry_id is not null and notified_at >= drawn_at)),
 constraint business_giveaway_fulfillment_order check (fulfilled_at is null or (notified_at is not null and fulfilled_at >= notified_at))
);
create index business_giveaway_open_idx on public.business_giveaway_campaigns(ends_at,claim_id);
create table public.business_giveaway_entries (
 id uuid default gen_random_uuid() not null,
 claim_id uuid not null references public.business_giveaway_campaigns(claim_id) on delete restrict,
 user_id uuid not null,
 entered_at timestamptz not null default clock_timestamp(),
 primary key (claim_id,id),
 unique (claim_id,user_id)
);
alter table public.business_giveaway_campaigns add constraint winner_from_same_campaign foreign key (claim_id,winner_entry_id)
  references public.business_giveaway_entries(claim_id,id) on delete restrict;
alter table public.business_giveaway_campaigns enable row level security;
alter table public.business_giveaway_entries enable row level security;
revoke all on public.business_giveaway_campaigns,public.business_giveaway_entries from public,anon,authenticated;
grant select on public.business_giveaway_campaigns,public.business_giveaway_entries to service_role;

create function public.approve_business_giveaway(claim uuid, approved_rules text, reviewer uuid)
returns text language plpgsql security definer set search_path='' as $$
declare closing timestamptz; launch timestamptz;
begin
 select (((requested_end+1)::timestamp) at time zone 'America/Chicago') into closing
   from public.business_giveaway_claims where id=claim for update;
 if not found then return 'missing'; end if;
 if exists (select 1 from public.business_giveaway_campaigns where claim_id=claim) then return 'already'; end if;
 launch:=clock_timestamp();
 if closing <= launch then return 'past'; end if;
 if approved_rules is null or length(trim(approved_rules)) not between 80 and 12000 then return 'invalid'; end if;
 insert into public.business_giveaway_campaigns(claim_id,rules,starts_at,ends_at,approved_by)
 values(claim,trim(approved_rules),launch,closing,reviewer);
 return 'approved';
end $$;

create function public.enter_business_giveaway(claim uuid, entrant uuid, entrant_profile uuid, accepted_rules text)
returns text language plpgsql security definer set search_path='' as $$
declare c public.business_giveaway_campaigns%rowtype;
begin
 select * into c from public.business_giveaway_campaigns where claim_id=claim for share;
 if not found then return 'missing'; end if;
 if exists(select 1 from public.business_giveaway_entries where claim_id=claim and user_id=entrant) then return 'entered'; end if;
 if clock_timestamp() < c.starts_at or clock_timestamp() >= c.ends_at or c.drawn_at is not null then return 'closed'; end if;
 if c.rules is distinct from accepted_rules then return 'rules'; end if;
 if exists(select 1 from public.business_giveaway_claims where id=claim and seller_id=entrant_profile) or entrant=c.approved_by then return 'ineligible'; end if;
 insert into public.business_giveaway_entries(claim_id,user_id) values(claim,entrant) on conflict(claim_id,user_id) do nothing;
 return 'entered';
end $$;

create function public.finish_business_giveaway(claim uuid, step text, ref text default null)
returns text language plpgsql security definer set search_path='' as $$
declare c public.business_giveaway_campaigns%rowtype; total integer; picked uuid;
begin
 select * into c from public.business_giveaway_campaigns where claim_id=claim for update;
 if not found then return 'missing'; end if;
 if step='draw' then
  if c.drawn_at is not null then return 'drawn'; end if;
  if clock_timestamp()<c.ends_at then return 'not_closed'; end if;
  select count(*)::integer into total from public.business_giveaway_entries where claim_id=claim;
  select id into picked from public.business_giveaway_entries where claim_id=claim order by pg_catalog.gen_random_uuid() limit 1;
  update public.business_giveaway_campaigns set drawn_at=clock_timestamp(),entry_count=total,winner_entry_id=picked where claim_id=claim;
  return 'drawn';
 end if;
 if c.winner_entry_id is null then return 'no_winner'; end if;
 if step='notice' then
  update public.business_giveaway_campaigns set notified_at=coalesce(notified_at,clock_timestamp()) where claim_id=claim;
  return 'notified';
 end if;
 if step='fulfill' then
  if c.notified_at is null then return 'not_notified'; end if;
  if ref is null or length(trim(ref)) not between 3 and 160 then return 'invalid'; end if;
  if c.fulfilled_at is null then update public.business_giveaway_campaigns set fulfilled_at=clock_timestamp(),fulfillment_ref=trim(ref) where claim_id=claim; end if;
  return 'fulfilled';
 end if;
 return 'invalid';
end $$;
revoke all on function public.approve_business_giveaway(uuid,text,uuid),
 public.enter_business_giveaway(uuid,uuid,uuid,text),public.finish_business_giveaway(uuid,text,text) from public,anon,authenticated;
grant execute on function public.approve_business_giveaway(uuid,text,uuid),
 public.enter_business_giveaway(uuid,uuid,uuid,text),public.finish_business_giveaway(uuid,text,text) to service_role;
