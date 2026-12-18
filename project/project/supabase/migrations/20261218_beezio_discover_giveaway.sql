-- Private candidate only. No activation, production entry or payment configured.
create table if not exists public.beezio_giveaway_campaign (
 id text primary key check(id='discover-local'), starts_at timestamptz, ends_at timestamptz,
 rules text, state text not null default 'draft' check(state in ('draft','scheduled','winner_pending','closed_no_entries')),
 prize_cents int not null default 2500 check(prize_cents=2500),
 check((starts_at is null and ends_at is null) or ends_at=starts_at+interval '720 hours')
);
insert into public.beezio_giveaway_campaign(id) values ('discover-local') on conflict do nothing;
create table if not exists public.beezio_giveaway_targets (
 id text primary key, title text not null, url text not null check(url ~ '^https://beezio[.]co/'), active boolean not null default true
);
create table if not exists public.beezio_giveaway_eligibility (
 user_id uuid primary key, verified_email text not null unique, name text not null, accepted_at timestamptz not null default now(), rules text not null
);
create table if not exists public.beezio_giveaway_permits (
 permit_hash text primary key, user_id uuid not null references public.beezio_giveaway_eligibility, session_hash text not null,
 event_id uuid not null, source text not null check(source in ('free_entry','share')), target_id text references public.beezio_giveaway_targets,
 challenge_hash text not null unique, issued_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '5 minutes', canceled boolean not null default false,
 unique(user_id,event_id),check((source='free_entry' and target_id is null) or (source='share' and target_id is not null))
);
create table if not exists public.beezio_giveaway_tickets (
 id bigint generated always as identity primary key, permit_hash text not null unique references public.beezio_giveaway_permits,
 user_id uuid not null references public.beezio_giveaway_eligibility, source text not null, target_id text references public.beezio_giveaway_targets, created_at timestamptz not null default now()
);
create index if not exists beezio_giveaway_user_tickets on public.beezio_giveaway_tickets(user_id,created_at);
create table if not exists public.beezio_giveaway_draw (
 id text primary key references public.beezio_giveaway_campaign, ticket_count bigint not null,
 winning_ticket bigint references public.beezio_giveaway_tickets, selected_offset bigint, drawn_at timestamptz not null default now(), drawn_by uuid not null
);
alter table public.beezio_giveaway_campaign enable row level security;
alter table public.beezio_giveaway_targets enable row level security;
alter table public.beezio_giveaway_eligibility enable row level security;
alter table public.beezio_giveaway_permits enable row level security;
alter table public.beezio_giveaway_tickets enable row level security;
alter table public.beezio_giveaway_draw enable row level security;
revoke all on public.beezio_giveaway_campaign,public.beezio_giveaway_targets,public.beezio_giveaway_eligibility,public.beezio_giveaway_permits,public.beezio_giveaway_tickets,public.beezio_giveaway_draw from public,anon,authenticated;

-- These RPCs are invoker security and service-role only. Campaign lock provides exact close/draw and entry serialization.
create or replace function public.beezio_giveaway_accept(p_user uuid,p_email text,p_name text,p_rules text) returns void language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 if c.state!='scheduled' or clock_timestamp()<c.starts_at or clock_timestamp()>=c.ends_at or c.rules is distinct from p_rules then raise exception 'not_open_or_rules_changed';end if;
 insert into public.beezio_giveaway_eligibility(user_id,verified_email,name,rules) values(p_user,lower(p_email),p_name,p_rules) on conflict(user_id) do nothing;
end $$;
create or replace function public.beezio_giveaway_prepare(p_user uuid,p_session text,p_event uuid,p_source text,p_target text,p_challenge text,p_permit text) returns text language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 if c.state!='scheduled' or clock_timestamp()<c.starts_at or clock_timestamp()>=c.ends_at or not exists(select 1 from public.beezio_giveaway_eligibility where user_id=p_user and rules=c.rules) then raise exception 'not_open_or_eligible';end if;
 if p_source='share' and not exists(select 1 from public.beezio_giveaway_targets where id=p_target and active) then raise exception 'invalid_target';end if;
 if (select count(*) from public.beezio_giveaway_permits where user_id=p_user and issued_at>now()-interval '1 minute')>=8 then raise exception 'too_many_attempts';end if;
 if exists(select 1 from public.beezio_giveaway_tickets where user_id=p_user and created_at>now()-interval '10 seconds') then raise exception 'cooldown';end if;
 update public.beezio_giveaway_permits set canceled=true where user_id=p_user and not exists(select 1 from public.beezio_giveaway_tickets t where t.permit_hash=beezio_giveaway_permits.permit_hash);
 insert into public.beezio_giveaway_permits(permit_hash,user_id,session_hash,event_id,source,target_id,challenge_hash) values(p_permit,p_user,p_session,p_event,p_source,p_target,p_challenge);
 return p_permit;
end $$;
create or replace function public.beezio_giveaway_complete(p_user uuid,p_session text,p_permit text,p_completion text) returns bigint language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype; p public.beezio_giveaway_permits%rowtype; ticket bigint;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 select * into p from public.beezio_giveaway_permits where permit_hash=p_permit and user_id=p_user and session_hash=p_session;
 if not found then raise exception 'invalid_permit';end if;
 if not ((p.source='share' and p_completion in ('native_share','copy_link')) or (p.source='free_entry' and p_completion='free_entry')) then raise exception 'invalid_completion';end if;
 select id into ticket from public.beezio_giveaway_tickets where permit_hash=p_permit;
 if found then return ticket;end if;
 if c.state!='scheduled' or clock_timestamp()<c.starts_at or clock_timestamp()>=c.ends_at or p.canceled or p.expires_at<=now() then raise exception 'not_open_or_permit_expired';end if;
 if p.source='share' and not exists(select 1 from public.beezio_giveaway_targets where id=p.target_id and active) then raise exception 'invalid_target';end if;
 if exists(select 1 from public.beezio_giveaway_tickets where user_id=p_user and created_at>now()-interval '10 seconds') then raise exception 'cooldown';end if;
 insert into public.beezio_giveaway_tickets(permit_hash,user_id,source,target_id) values(p_permit,p_user,p.source,p.target_id) returning id into ticket;
 return ticket;
end $$;
create or replace function public.beezio_giveaway_draw_once(p_admin uuid,p_random bigint) returns public.beezio_giveaway_draw language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype; outrow public.beezio_giveaway_draw%rowtype; n bigint; win bigint;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 select * into outrow from public.beezio_giveaway_draw where id=c.id; if found then return outrow;end if;
 if c.state!='scheduled' or clock_timestamp()<c.ends_at then raise exception 'draw_not_ready';end if;
 select count(*) into n from public.beezio_giveaway_tickets;
 -- Server selects unbiased random offset using crypto.randomInt(count); no tickets can be added after close.
 if n>0 then
  if p_random is null or p_random<0 or p_random>=n then raise exception 'invalid_random_offset';end if;
  select id into win from public.beezio_giveaway_tickets order by id offset p_random limit 1;
 end if;
 insert into public.beezio_giveaway_draw(id,ticket_count,winning_ticket,selected_offset,drawn_by) values(c.id,n,win,case when n=0 then null else p_random end,p_admin) returning * into outrow;
 update public.beezio_giveaway_campaign set state=case when n=0 then 'closed_no_entries' else 'winner_pending' end where id=c.id;
 return outrow;
end $$;
revoke execute on function public.beezio_giveaway_accept(uuid,text,text,text),public.beezio_giveaway_prepare(uuid,text,uuid,text,text,text,text),public.beezio_giveaway_complete(uuid,text,text,text),public.beezio_giveaway_draw_once(uuid,bigint) from public,anon,authenticated;
grant execute on function public.beezio_giveaway_accept(uuid,text,text,text),public.beezio_giveaway_prepare(uuid,text,uuid,text,text,text,text),public.beezio_giveaway_complete(uuid,text,text,text),public.beezio_giveaway_draw_once(uuid,bigint) to service_role;
grant select,insert,update on public.beezio_giveaway_campaign,public.beezio_giveaway_targets,public.beezio_giveaway_eligibility,public.beezio_giveaway_permits,public.beezio_giveaway_tickets,public.beezio_giveaway_draw to service_role;
grant usage,select on sequence public.beezio_giveaway_tickets_id_seq to service_role;

alter table public.beezio_giveaway_campaign add column if not exists sponsor_identity text;
alter table public.beezio_giveaway_campaign add column if not exists sponsor_address text;
alter table public.beezio_giveaway_campaign add column if not exists activated_by uuid;
alter table public.beezio_giveaway_draw add column if not exists notified_at timestamptz;
alter table public.beezio_giveaway_draw add column if not exists notice_reference text;
alter table public.beezio_giveaway_draw add column if not exists fulfilled_at timestamptz;
alter table public.beezio_giveaway_draw add column if not exists fulfillment_reference text;
create table if not exists public.beezio_giveaway_exclusions (
 user_id uuid primary key references public.beezio_giveaway_eligibility, reason text not null, recorded_at timestamptz not null default now(), recorded_by uuid not null
);
create table if not exists public.beezio_giveaway_draw_history (
 history_id bigint generated always as identity primary key, old_draw jsonb not null, reason text not null, recorded_at timestamptz not null default now(), recorded_by uuid not null
);
alter table public.beezio_giveaway_exclusions enable row level security;
alter table public.beezio_giveaway_draw_history enable row level security;
revoke all on public.beezio_giveaway_exclusions,public.beezio_giveaway_draw_history from public,anon,authenticated;
grant select,insert on public.beezio_giveaway_exclusions,public.beezio_giveaway_draw_history to service_role;
grant usage,select on sequence public.beezio_giveaway_draw_history_history_id_seq to service_role;

create or replace function public.beezio_giveaway_activate(p_admin uuid,p_identity text,p_address text,p_rules text) returns public.beezio_giveaway_campaign language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype; t timestamptz;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 if c.state!='draft' or c.starts_at is not null or length(trim(p_identity))<3 or length(trim(p_address))<12 or length(trim(p_rules))<500 then raise exception 'activation_not_ready';end if;
 if not exists(select 1 from public.beezio_giveaway_targets where active) then raise exception 'no_verified_targets';end if;
 t=clock_timestamp();
 update public.beezio_giveaway_campaign set state='scheduled',starts_at=t,ends_at=t+interval '720 hours',sponsor_identity=p_identity,sponsor_address=p_address,rules=p_rules,activated_by=p_admin where id=c.id returning * into c;
 return c;
end $$;
create or replace function public.beezio_giveaway_record_notice(p_admin uuid,p_reference text) returns public.beezio_giveaway_draw language plpgsql set search_path='' as $$
declare d public.beezio_giveaway_draw%rowtype;
begin
 select * into d from public.beezio_giveaway_draw where id='discover-local' for update;
 if not found or d.winning_ticket is null or d.fulfilled_at is not null or length(trim(p_reference))<8 then raise exception 'notice_not_ready';end if;
 update public.beezio_giveaway_draw set notified_at=coalesce(notified_at,clock_timestamp()),notice_reference=coalesce(notice_reference,p_reference) where id=d.id returning * into d;
 return d;
end $$;
create or replace function public.beezio_giveaway_fulfill(p_admin uuid,p_reference text) returns public.beezio_giveaway_draw language plpgsql set search_path='' as $$
declare d public.beezio_giveaway_draw%rowtype;
begin
 select * into d from public.beezio_giveaway_draw where id='discover-local' for update;
 if not found or d.winning_ticket is null or d.notified_at is null or length(trim(p_reference))<8 then raise exception 'fulfillment_not_ready';end if;
 update public.beezio_giveaway_draw set fulfilled_at=coalesce(fulfilled_at,clock_timestamp()),fulfillment_reference=coalesce(fulfillment_reference,p_reference) where id=d.id returning * into d;
 return d;
end $$;
create or replace function public.beezio_giveaway_alternate(p_admin uuid,p_previous bigint,p_reason text,p_details text,p_random bigint) returns public.beezio_giveaway_draw language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype;d public.beezio_giveaway_draw%rowtype; u uuid;n bigint;win bigint;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 select * into d from public.beezio_giveaway_draw where id=c.id for update;
 if not found or d.winning_ticket is distinct from p_previous or d.winning_ticket is null or d.fulfilled_at is not null or length(trim(p_details))<12 then raise exception 'alternate_not_ready';end if;
 if p_reason not in ('ineligible','declined','no_response') then raise exception 'invalid_reason';end if;
 if p_reason='no_response' and (d.notified_at is null or clock_timestamp()<d.notified_at+interval '7 days') then raise exception 'claim_window_not_over';end if;
 select user_id into u from public.beezio_giveaway_tickets where id=d.winning_ticket;
 insert into public.beezio_giveaway_exclusions(user_id,reason,recorded_by) values(u,p_reason||': '||p_details,p_admin);
 insert into public.beezio_giveaway_draw_history(old_draw,reason,recorded_by) values(to_jsonb(d),p_reason||': '||p_details,p_admin);
 select count(*) into n from public.beezio_giveaway_tickets t where not exists(select 1 from public.beezio_giveaway_exclusions e where e.user_id=t.user_id);
 if n>0 then
  if p_random is null or p_random<0 or p_random>=n then raise exception 'invalid_random_offset';end if;
  select id into win from public.beezio_giveaway_tickets t where not exists(select 1 from public.beezio_giveaway_exclusions e where e.user_id=t.user_id) order by id offset p_random limit 1;
 end if;
 update public.beezio_giveaway_draw set ticket_count=n,winning_ticket=win,selected_offset=case when n=0 then null else p_random end,drawn_at=clock_timestamp(),drawn_by=p_admin,notified_at=null,notice_reference=null where id=d.id returning * into d;
 update public.beezio_giveaway_campaign set state=case when n=0 then 'closed_no_entries' else 'winner_pending' end where id=c.id;
 return d;
end $$;
revoke execute on function public.beezio_giveaway_activate(uuid,text,text,text),public.beezio_giveaway_record_notice(uuid,text),public.beezio_giveaway_fulfill(uuid,text),public.beezio_giveaway_alternate(uuid,bigint,text,text,bigint) from public,anon,authenticated;
grant execute on function public.beezio_giveaway_activate(uuid,text,text,text),public.beezio_giveaway_record_notice(uuid,text),public.beezio_giveaway_fulfill(uuid,text),public.beezio_giveaway_alternate(uuid,bigint,text,text,bigint) to service_role;
