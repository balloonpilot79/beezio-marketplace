-- Permanent first-touch attribution. Existing product click/referral tables are untouched.
begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

alter table public.profiles
  add column if not exists referred_by_affiliate_id uuid,
  add column if not exists lifetime_affiliate_attributed_at timestamptz;
do $preflight$
declare ref_col smallint; id_col smallint; ref_type oid;
begin
  select attnum,atttypid into strict ref_col,ref_type from pg_catalog.pg_attribute
  where attrelid='public.profiles'::regclass and attname='referred_by_affiliate_id' and not attisdropped;
  select attnum into strict id_col from pg_catalog.pg_attribute
  where attrelid='public.profiles'::regclass and attname='id' and not attisdropped;
  if ref_type<>'pg_catalog.uuid'::regtype then raise exception 'Expected a UUID profiles.referred_by_affiliate_id before lifetime attribution'; end if;
  if exists(select 1 from public.profiles p where p.referred_by_affiliate_id is not null
    and not exists(select 1 from public.profiles a where a.id=p.referred_by_affiliate_id)) then
    raise exception 'Resolve orphaned legacy profile referral IDs before lifetime attribution';
  end if;
  if not exists(select 1 from pg_catalog.pg_constraint
    where conrelid='public.profiles'::regclass and confrelid=conrelid and contype='f'
      and conkey=array[ref_col] and confkey=array[id_col] and convalidated) then
    alter table public.profiles add constraint profiles_lifetime_affiliate_fk
      foreign key (referred_by_affiliate_id) references public.profiles(id) on delete set null;
  end if;
end $preflight$;
create index if not exists idx_profiles_referred_by_affiliate on public.profiles(referred_by_affiliate_id);
comment on column public.profiles.lifetime_affiliate_attributed_at is
  'Email-confirmed signup time at which the verified, immutable lifetime affiliate link was committed. Historic unverified referral IDs are not lifetime attribution.';

create index if not exists lifetime_affiliate_code_lookup_idx on public.profiles(lower(referral_code));
create index if not exists lifetime_affiliate_username_lookup_idx on public.profiles(lower(username));
create index if not exists lifetime_affiliate_store_alias_lookup_idx on public.affiliate_store_settings(lower(subdomain));

create schema if not exists beezio_affiliate_private;
revoke all on schema beezio_affiliate_private from public, anon, authenticated, service_role;
create table if not exists beezio_affiliate_private.signing_secret (
  singleton boolean primary key default true check (singleton),
  signing_key text not null
);
insert into beezio_affiliate_private.signing_secret(signing_key)
values (gen_random_uuid()::text || gen_random_uuid()::text) on conflict (singleton) do nothing;
create table if not exists beezio_affiliate_private.signup_capture (
  owner_user_id uuid primary key references auth.users(id) on delete cascade,
  referrer_profile_id uuid not null
);
alter table beezio_affiliate_private.signing_secret enable row level security;
alter table beezio_affiliate_private.signup_capture enable row level security;
revoke all on all tables in schema beezio_affiliate_private from public, anon, authenticated, service_role;

-- The pre-existing profiles webhook serializes rows by default. Keep its
-- configured destination, request options, trigger state and hook audit, but
-- never include either lifetime attribution field in outbound payloads.
create or replace function beezio_affiliate_private.send_profile_hook_without_attribution()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  id bigint;
  old_clean jsonb := to_jsonb(old) - 'referred_by_affiliate_id' - 'lifetime_affiliate_attributed_at';
  new_clean jsonb := to_jsonb(new) - 'referred_by_affiliate_id' - 'lifetime_affiliate_attributed_at';
  headers jsonb := coalesce(nullif(tg_argv[2], 'null')::jsonb, '{"Content-Type":"application/json"}');
  params jsonb := coalesce(nullif(tg_argv[3], 'null')::jsonb, '{}');
  timeout_ms integer := coalesce(nullif(tg_argv[4], 'null')::integer, 1000);
begin
  if tg_op='UPDATE' and old_clean=new_clean and to_jsonb(old) is distinct from to_jsonb(new) then return new; end if;
  if tg_argv[1]='POST' then
    id := net.http_post(tg_argv[0], jsonb_build_object(
      'record',new_clean, 'old_record',old_clean, 'type',tg_op, 'table',tg_table_name, 'schema',tg_table_schema
    ), params, headers, timeout_ms);
  elsif tg_argv[1]='GET' then
    id := net.http_get(tg_argv[0], params, headers, timeout_ms);
  else
    raise exception 'Unsupported profile hook HTTP method';
  end if;
  insert into supabase_functions.hooks(hook_table_id,hook_name,request_id) values(tg_relid,tg_name,id);
  return new;
end $$;

do $redact$
declare row record; rewritten text; original text;
begin
  for row in
    select t.oid,t.tgname,t.tgenabled from pg_catalog.pg_trigger t
    join pg_catalog.pg_proc f on f.oid=t.tgfoid join pg_catalog.pg_namespace n on n.oid=f.pronamespace
    where t.tgrelid='public.profiles'::regclass and not t.tgisinternal
      and n.nspname='supabase_functions' and f.proname='http_request'
  loop
    -- The DDL, including hook settings, never leaves the database transaction.
    original := pg_catalog.pg_get_triggerdef(row.oid,false);
    rewritten := regexp_replace(original, '(EXECUTE (FUNCTION|PROCEDURE) )("?(supabase_functions)"?\.)?"?http_request"?\(',
      '\1beezio_affiliate_private.send_profile_hook_without_attribution(');
    if rewritten=original or rewritten not like 'CREATE TRIGGER %' then
      raise exception 'Profiles webhook cannot be safely redacted; review it before applying lifetime attribution';
    end if;
    begin
      execute 'CREATE OR REPLACE TRIGGER ' || substr(rewritten,length('CREATE TRIGGER ')+1);
      if row.tgenabled <> 'O' then
        execute format('alter table public.profiles %s trigger %I',
          case row.tgenabled when 'D' then 'disable' when 'R' then 'enable replica' when 'A' then 'enable always' end, row.tgname);
      end if;
    exception when others then
      raise exception 'Profiles webhook cannot be safely redacted; review it before applying lifetime attribution';
    end;
  end loop;
end $redact$;

create or replace function beezio_affiliate_private.sign_capture(payload text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare crypto_schema text; key_value text; signature text;
begin
  select n.nspname into strict crypto_schema from pg_catalog.pg_extension e
    join pg_catalog.pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto';
  select signing_key into strict key_value from beezio_affiliate_private.signing_secret where singleton;
  execute pg_catalog.format('select pg_catalog.encode(%I.hmac($1,$2,$3), ''hex'')', crypto_schema)
    into signature using payload, key_value, 'sha256';
  return signature;
end $$;

create or replace function beezio_affiliate_private.eligible_referrer(profile_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.user_id from public.profiles p join auth.users u on u.id=p.user_id
  where p.id=profile_id and u.email_confirmed_at is not null and nullif(btrim(u.email),'') is not null
    and exists (
      select 1 from public.user_roles r where r.user_id=u.id and r.is_active is true
      and lower(r.role::text) in ('affiliate','partner','influencer','ambassador','buyer')
    )
$$;

-- Issues a signed 90-day capture without persisting browser visits. Public calls
-- return only the signed receipt with the public profile ID; ambiguous aliases fail closed.
create or replace function public.capture_lifetime_affiliate(referral_code text, observed_at bigint default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare raw_code text := btrim(referral_code); found_id uuid; candidates uuid[]; payload text; explicit_id uuid; deterministic_id uuid; now_seconds bigint;
begin
  if raw_code is null or raw_code !~ '^[A-Za-z0-9_-]{1,64}$' then return null; end if;
  if raw_code ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then explicit_id:=raw_code::uuid;
  elsif raw_code ~* '^BZO[0-9a-f]{32}$' then deterministic_id:=substring(raw_code from 4)::uuid;
  end if;
  select array_agg(candidate.id) into candidates from (
    select p.id from public.profiles p
    where (lower(p.referral_code)=lower(raw_code) or lower(p.username)=lower(raw_code)
      or p.id=deterministic_id or p.id=explicit_id or p.user_id=explicit_id
      or exists (select 1 from public.affiliate_store_settings s where lower(s.subdomain)=lower(raw_code)
        and (s.affiliate_id=p.id or s.affiliate_id=p.user_id)))
      and beezio_affiliate_private.eligible_referrer(p.id) is not null
    limit 2
  ) candidate;
  if coalesce(cardinality(candidates),0) <> 1 then return null; end if;
  found_id := candidates[1];
  if beezio_affiliate_private.eligible_referrer(found_id) is not distinct from auth.uid() then return null; end if;
  now_seconds := floor(extract(epoch from statement_timestamp()))::bigint;
  if observed_at <= now_seconds - 7776000 then return null; end if;
  payload := found_id::text || '.' || least(coalesce(observed_at,now_seconds),now_seconds)::text;
  return payload || '.' || beezio_affiliate_private.sign_capture(payload);
end $$;

create or replace function beezio_affiliate_private.read_capture(receipt text)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare parts text[]; epoch_seconds bigint; now_seconds bigint;
begin
  if receipt is null or receipt !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9]{10}\.[0-9a-f]{64}$' then return null; end if;
  parts := string_to_array(receipt, '.');
  now_seconds := floor(extract(epoch from statement_timestamp()))::bigint;
  epoch_seconds := parts[2]::bigint;
  if epoch_seconds > now_seconds or epoch_seconds <= now_seconds - 7776000 then return null; end if;
  if parts[3] <> beezio_affiliate_private.sign_capture(parts[1] || '.' || parts[2]) then return null; end if;
  return parts[1]::uuid;
end $$;

-- The profile column cannot be set or changed by a browser or service token.
-- Only the nested signup trigger can set both columns; allow FK cleanup after
-- a referrer profile is deleted without making the signup re-attributable.
create or replace function beezio_affiliate_private.guard_lifetime_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.referred_by_affiliate_id is not null or new.lifetime_affiliate_attributed_at is not null then
      raise exception 'Lifetime affiliate fields cannot be supplied directly' using errcode='42501';
    end if;
  elsif (new.referred_by_affiliate_id,new.lifetime_affiliate_attributed_at)
    is distinct from (old.referred_by_affiliate_id,old.lifetime_affiliate_attributed_at) then
    if pg_trigger_depth()>1 and old.referred_by_affiliate_id is not null and new.referred_by_affiliate_id is null
      and new.lifetime_affiliate_attributed_at is not distinct from old.lifetime_affiliate_attributed_at
      and not exists(select 1 from public.profiles p where p.id=old.referred_by_affiliate_id) then
      return new;
    end if;
    if pg_trigger_depth()<2 or old.referred_by_affiliate_id is not null or old.lifetime_affiliate_attributed_at is not null
      or new.referred_by_affiliate_id is null or new.lifetime_affiliate_attributed_at is null
      or not exists(select 1 from beezio_affiliate_private.signup_capture c
        where c.owner_user_id=new.user_id and c.referrer_profile_id=new.referred_by_affiliate_id) then
      raise exception 'Lifetime affiliate attribution is immutable' using errcode='42501';
    end if;
  end if;
  return new;
end $$;
create or replace trigger beezio_guard_lifetime_affiliate_fields before insert or update on public.profiles
  for each row execute function beezio_affiliate_private.guard_lifetime_fields();

create or replace function beezio_affiliate_private.auth_signup_attribution()
returns trigger language plpgsql security definer set search_path = '' as $$
declare referrer uuid; referrer_user uuid;
begin
  if tg_op='INSERT' then
    referrer := beezio_affiliate_private.read_capture(new.raw_user_meta_data ->> 'lifetime_affiliate_capture');
    referrer_user := beezio_affiliate_private.eligible_referrer(referrer);
    if referrer_user is not null and referrer_user <> new.id then
      insert into beezio_affiliate_private.signup_capture values(new.id,referrer) on conflict do nothing;
    end if;
  elsif old.email_confirmed_at is not null then
    return new;
  end if;
  if new.email_confirmed_at is null or nullif(btrim(new.email),'') is null then return new; end if;
  select c.referrer_profile_id into referrer from beezio_affiliate_private.signup_capture c where c.owner_user_id=new.id;
  if referrer is null then return new; end if;
  referrer_user := beezio_affiliate_private.eligible_referrer(referrer);
  if referrer_user is not null and referrer_user <> new.id then
    update public.profiles p
    set referred_by_affiliate_id=referrer, lifetime_affiliate_attributed_at=clock_timestamp()
    where p.id=(select mine.id from public.profiles mine where mine.user_id=new.id order by (mine.id=new.id) desc,mine.id limit 1)
      and p.referred_by_affiliate_id is null and p.lifetime_affiliate_attributed_at is null
      and p.id<>referrer;
  end if;
  delete from beezio_affiliate_private.signup_capture where owner_user_id=new.id;
  return new;
end $$;
-- AFTER INSERT names are ordered alphabetically: the original account/profile
-- provisioning trigger runs before the attribution trigger handles confirmed signups.
create or replace trigger zzz_beezio_lifetime_affiliate_signup after insert or update of email_confirmed_at on auth.users
  for each row execute function beezio_affiliate_private.auth_signup_attribution();

create or replace function public.resolve_lifetime_affiliate_referrer(owner uuid, as_of timestamptz default now())
returns uuid language sql stable security definer set search_path='' as $$
  select case when count(*)=1 then (array_agg(p.referred_by_affiliate_id))[1] end
  from public.profiles p
  where p.user_id=owner or p.id=owner
  having count(*) filter (where p.lifetime_affiliate_attributed_at is not null
    and p.lifetime_affiliate_attributed_at<=as_of and p.referred_by_affiliate_id is not null)=1
$$;

revoke all on all functions in schema beezio_affiliate_private from public, anon, authenticated, service_role;
revoke all on function public.capture_lifetime_affiliate(text,bigint), public.resolve_lifetime_affiliate_referrer(uuid,timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.capture_lifetime_affiliate(text,bigint) to anon, authenticated;
grant execute on function public.resolve_lifetime_affiliate_referrer(uuid,timestamptz) to service_role;

commit;
