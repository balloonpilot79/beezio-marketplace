-- Preserve existing permanent referral links, product attribution, signing keys,
-- and audited profile hooks. Only the window to complete a new referral changes.
begin;

-- Issues a signed 60-day capture without persisting browser visits. Public calls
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
  if observed_at <= now_seconds - 5184000 then return null; end if;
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
  if epoch_seconds > now_seconds or epoch_seconds <= now_seconds - 5184000 then return null; end if;
  if parts[3] <> beezio_affiliate_private.sign_capture(parts[1] || '.' || parts[2]) then return null; end if;
  return parts[1]::uuid;
end $$;

commit;
