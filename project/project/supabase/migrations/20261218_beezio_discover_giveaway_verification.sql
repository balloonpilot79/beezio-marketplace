-- Additive draft verification gates. No campaign activation, no email send, no personal address.
alter table public.beezio_giveaway_campaign add column if not exists sponsor_contact_email text;
alter table public.beezio_giveaway_campaign add column if not exists human_verified_at timestamptz;
alter table public.beezio_giveaway_campaign add column if not exists human_verified_by uuid;
alter table public.beezio_giveaway_campaign add column if not exists email_verified_at timestamptz;
alter table public.beezio_giveaway_campaign add column if not exists email_verified_by uuid;
create table if not exists public.beezio_giveaway_email_check (
 id text primary key check(id='discover-local'), code_hash text not null, attempted_at timestamptz not null,
 expires_at timestamptz not null, provider_reference text, failures integer not null default 0
);
alter table public.beezio_giveaway_email_check enable row level security;
revoke all on public.beezio_giveaway_email_check from public,anon,authenticated;
grant select,insert,update on public.beezio_giveaway_email_check to service_role;
create or replace function public.beezio_giveaway_email_reserve(p_hash text) returns void language plpgsql set search_path='' as $$
declare row public.beezio_giveaway_email_check%rowtype;
begin
 perform 1 from public.beezio_giveaway_campaign where id='discover-local' and state='draft' for update;
 if not found then raise exception 'draft_only';end if;
 select * into row from public.beezio_giveaway_email_check where id='discover-local';
 if found and clock_timestamp()<row.attempted_at+interval '2 minutes' then raise exception 'email_check_rate';end if;
 insert into public.beezio_giveaway_email_check(id,code_hash,attempted_at,expires_at) values('discover-local',p_hash,clock_timestamp(),clock_timestamp()+interval '15 minutes')
 on conflict(id) do update set code_hash=excluded.code_hash,attempted_at=excluded.attempted_at,expires_at=excluded.expires_at,provider_reference=null,failures=0;
 update public.beezio_giveaway_campaign set email_verified_at=null,email_verified_by=null where id='discover-local';
end $$;
create or replace function public.beezio_giveaway_email_confirm(p_admin uuid,p_hash text) returns boolean language plpgsql set search_path='' as $$
declare row public.beezio_giveaway_email_check%rowtype;
begin
 perform 1 from public.beezio_giveaway_campaign where id='discover-local' and state='draft' for update;
 if not found then return false;end if;
 select * into row from public.beezio_giveaway_email_check where id='discover-local' for update;
 if not found or row.provider_reference is null or row.expires_at<=clock_timestamp() or row.failures>=5 then return false;end if;
 if row.code_hash<>p_hash then update public.beezio_giveaway_email_check set failures=failures+1 where id=row.id;return false;end if;
 update public.beezio_giveaway_email_check set expires_at=clock_timestamp() where id=row.id;
 update public.beezio_giveaway_campaign set email_verified_at=clock_timestamp(),email_verified_by=p_admin,sponsor_contact_email='support@beezio.co' where id=row.id;
 return true;
end $$;
-- Replace the street-address policy gate with a verified public email option. This is not legal clearance.
-- Original function signature is the same; parameter cannot be renamed during CREATE OR REPLACE.
create or replace function public.beezio_giveaway_activate(p_admin uuid,p_identity text,p_address text,p_rules text) returns public.beezio_giveaway_campaign language plpgsql set search_path='' as $$
declare c public.beezio_giveaway_campaign%rowtype; t timestamptz;
begin
 select * into c from public.beezio_giveaway_campaign where id='discover-local' for update;
 if c.state!='draft' or c.starts_at is not null or length(trim(p_identity))<3 or lower(trim(p_address))<>'support@beezio.co' or length(trim(p_rules))<500 then raise exception 'activation_not_ready';end if;
 if c.human_verified_at is null or c.human_verified_at<clock_timestamp()-interval '24 hours' or c.email_verified_at is null or c.email_verified_at<clock_timestamp()-interval '24 hours' or c.sponsor_contact_email<>'support@beezio.co' then raise exception 'provider_checks_required';end if;
 if not exists(select 1 from public.beezio_giveaway_targets where active) then raise exception 'no_verified_targets';end if;
 t=clock_timestamp();
 update public.beezio_giveaway_campaign set state='scheduled',starts_at=t,ends_at=t+interval '720 hours',sponsor_identity=p_identity,sponsor_address=null,sponsor_contact_email='support@beezio.co',rules=p_rules,activated_by=p_admin where id=c.id returning * into c;
 return c;
end $$;
revoke execute on function public.beezio_giveaway_email_reserve(text),public.beezio_giveaway_email_confirm(uuid,text) from public,anon,authenticated;
grant execute on function public.beezio_giveaway_email_reserve(text),public.beezio_giveaway_email_confirm(uuid,text) to service_role;
