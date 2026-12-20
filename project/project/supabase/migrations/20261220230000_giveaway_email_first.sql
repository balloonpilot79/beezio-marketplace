-- Narrow, server-owned giveaway registration exception; ordinary signup keeps its address requirement.
CREATE OR REPLACE FUNCTION public.hook_require_signup_address(event jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  address jsonb := event -> 'user' -> 'user_metadata';
BEGIN
  IF event -> 'user' -> 'app_metadata' -> 'beezio_giveaway_only' = 'true'::jsonb
    AND address ->> 'role' = 'buyer' THEN
    RETURN '{}'::jsonb;
  END IF;
  IF jsonb_typeof(address -> 'street_address') IS DISTINCT FROM 'string'
    OR (address ->> 'street_address') !~ '[^[:space:]]'
    OR jsonb_typeof(address -> 'city') IS DISTINCT FROM 'string'
    OR (address ->> 'city') !~ '[^[:space:]]'
    OR jsonb_typeof(address -> 'state') IS DISTINCT FROM 'string'
    OR upper(btrim(address ->> 'state')) !~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$'
    OR jsonb_typeof(address -> 'zip_code') IS DISTINCT FROM 'string'
    OR btrim(address ->> 'zip_code') !~ '^[0-9]{5}(-[0-9]{4})?$' THEN
    RETURN jsonb_build_object('error', jsonb_build_object(
      'http_code', 400,
      'message', 'Enter your street address, city, U.S. state, and valid ZIP code.'
    ));
  END IF;
  RETURN '{}'::jsonb;
END;
$function$;
CREATE OR REPLACE FUNCTION beezio_internal.enqueue_signup_welcome()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.email_confirmed_at is not null and new.email is not null
      and new.created_at >= '2026-11-13T00:00:00Z'::timestamptz
      and not coalesce(new.raw_app_meta_data -> 'beezio_giveaway_only' = 'true'::jsonb, false)
      and not coalesce(new.raw_app_meta_data ?| array['business_welcome_sent_at', 'shopper_welcome_sent_at'], false) then
    insert into public.signup_welcome_jobs (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end;
$function$;

-- Reservations are service-only, atomic, and store keyed hashes rather than email addresses or IPs.
CREATE TABLE beezio_private.giveaway_email_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email_hash text NOT NULL CHECK (email_hash ~ '^[a-f0-9]{64}$'),
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
  requested_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE beezio_private.giveaway_email_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON beezio_private.giveaway_email_requests FROM PUBLIC, anon, authenticated;
CREATE INDEX ON beezio_private.giveaway_email_requests (requested_at);
CREATE INDEX ON beezio_private.giveaway_email_requests (email_hash,requested_at);
CREATE INDEX ON beezio_private.giveaway_email_requests (ip_hash,requested_at);

CREATE FUNCTION public.beezio_reserve_giveaway_email(p_email_hash text,p_ip_hash text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_email_hash IS NULL OR p_ip_hash IS NULL OR p_email_hash !~ '^[a-f0-9]{64}$' OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(893716245);
  DELETE FROM beezio_private.giveaway_email_requests WHERE requested_at < now() - interval '48 hours';
  IF EXISTS (SELECT 1 FROM beezio_private.giveaway_email_requests WHERE email_hash=p_email_hash AND requested_at > now()-interval '60 seconds')
    OR (SELECT count(*) FROM beezio_private.giveaway_email_requests WHERE email_hash=p_email_hash AND requested_at > now()-interval '24 hours') >= 3
    OR (SELECT count(*) FROM beezio_private.giveaway_email_requests WHERE ip_hash=p_ip_hash AND requested_at > now()-interval '1 hour') >= 8
    OR (SELECT count(*) FROM beezio_private.giveaway_email_requests WHERE requested_at > now()-interval '24 hours') >= 100 THEN
    RETURN false;
  END IF;
  INSERT INTO beezio_private.giveaway_email_requests(email_hash,ip_hash) VALUES(p_email_hash,p_ip_hash);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.beezio_reserve_giveaway_email(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.beezio_reserve_giveaway_email(text,text) TO service_role;
