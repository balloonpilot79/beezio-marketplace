-- SOURCE-ONLY REVIEW. New explicitly marked optional single-ad checkout
-- snapshots; no backfill, no payable earnings, no existing contract change.
BEGIN;
CREATE SCHEMA beezio_ad_referral_private;
REVOKE ALL ON SCHEMA beezio_ad_referral_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE beezio_ad_referral_private.policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 rate_basis_points integer CHECK(rate_basis_points BETWEEN 0 AND 10000),
 cost_policy_version text, refund_policy_version text, approval_reference text,
 approved_at timestamptz,
 CHECK(NOT enabled OR (rate_basis_points IS NOT NULL AND nullif(btrim(cost_policy_version),'') IS NOT NULL
  AND nullif(btrim(refund_policy_version),'') IS NOT NULL AND nullif(btrim(approval_reference),'') IS NOT NULL AND approved_at IS NOT NULL))
);
INSERT INTO beezio_ad_referral_private.policy(singleton) VALUES(true);
ALTER TABLE public.business_ad_checkouts ADD COLUMN ad_referral_snapshot_v1 boolean NOT NULL DEFAULT false;
CREATE TABLE beezio_ad_referral_private.snapshots (
 checkout_id uuid PRIMARY KEY REFERENCES public.business_ad_checkouts(id) ON DELETE RESTRICT,
 owner_user_id uuid NOT NULL, merchant_profile_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
 partner_profile_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
 partner_user_id uuid, attribution text NOT NULL CHECK(attribution IN ('none','valid-frozen','invalid-or-ambiguous')),
 frozen_at timestamptz NOT NULL, policy_enabled boolean NOT NULL,
 rate_basis_points integer CHECK(rate_basis_points BETWEEN 0 AND 10000),cost_policy_version text,refund_policy_version text,
 approval_reference text,approved_at timestamptz,
 CHECK((attribution='valid-frozen')=(partner_profile_id IS NOT NULL AND partner_user_id IS NOT NULL)),
 CHECK(partner_user_id IS NULL OR partner_user_id<>owner_user_id),
 CHECK(partner_profile_id IS NULL OR merchant_profile_id IS NOT NULL AND partner_profile_id<>merchant_profile_id)
);
-- This is a review event ledger, not a payout ledger. Every payable amount
-- is permanently zero in this release, including the "approved" test state.
CREATE TABLE beezio_ad_referral_private.review_events (
 paypal_env text NOT NULL CHECK(paypal_env IN ('sandbox','live')),provider_id text NOT NULL,
 entry_type text NOT NULL CHECK(entry_type IN ('capture','refund','reversal')),
 checkout_id uuid NOT NULL REFERENCES beezio_ad_referral_private.snapshots(checkout_id) ON DELETE RESTRICT,
 gross_cents integer NOT NULL CHECK(gross_cents>0),provider_fee_cents integer,provider_net_cents integer,
 total_adjusted_gross_cents integer NOT NULL CHECK(total_adjusted_gross_cents>=0),
 reason text NOT NULL, payable_cents integer NOT NULL DEFAULT 0 CHECK(payable_cents=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(paypal_env,entry_type,provider_id)
);
ALTER TABLE beezio_ad_referral_private.policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE beezio_ad_referral_private.snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE beezio_ad_referral_private.review_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA beezio_ad_referral_private FROM PUBLIC,anon,authenticated,service_role;

-- Even privileged accidental edits cannot mutate immutable review evidence.
-- No service or public grants on this private function or its tables.
CREATE FUNCTION beezio_ad_referral_private.deny_evidence_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'Advertising referral evidence is append-only'; END $$;
REVOKE ALL ON FUNCTION beezio_ad_referral_private.deny_evidence_mutation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER immutable_ad_referral_snapshot BEFORE UPDATE OR DELETE ON beezio_ad_referral_private.snapshots
FOR EACH ROW EXECUTE FUNCTION beezio_ad_referral_private.deny_evidence_mutation();
CREATE TRIGGER append_only_ad_referral_review BEFORE UPDATE OR DELETE ON beezio_ad_referral_private.review_events
FOR EACH ROW EXECUTE FUNCTION beezio_ad_referral_private.deny_evidence_mutation();

CREATE FUNCTION public.guard_ad_referral_snapshot_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.ad_referral_snapshot_v1 IS DISTINCT FROM OLD.ad_referral_snapshot_v1 THEN RAISE EXCEPTION 'Ad referral cohort is immutable'; END IF;
  IF OLD.ad_referral_snapshot_v1 AND (NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id OR NEW.created_at IS DISTINCT FROM OLD.created_at
   OR NEW.paypal_env IS DISTINCT FROM OLD.paypal_env OR NEW.total_cents IS DISTINCT FROM OLD.total_cents
   OR NEW.placement IS DISTINCT FROM OLD.placement OR NEW.details IS DISTINCT FROM OLD.details OR NEW.windows IS DISTINCT FROM OLD.windows) THEN
   RAISE EXCEPTION 'Marked advertising quote is immutable';
  END IF;
 ELSIF NEW.ad_referral_snapshot_v1 AND current_user NOT IN ('postgres','service_role','supabase_admin') THEN RAISE EXCEPTION 'Only advertising server may mark cohort';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_ad_referral_snapshot_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER ad_referral_snapshot_v1_scope BEFORE INSERT OR UPDATE ON public.business_ad_checkouts
FOR EACH ROW EXECUTE FUNCTION public.guard_ad_referral_snapshot_v1();

CREATE FUNCTION public.freeze_ad_referral_snapshot_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE merchant uuid; merchant_count bigint; prior uuid; prior_count bigint; permanent uuid; candidate uuid;
 partner_owner uuid; partner_count bigint; owner_count bigint; attribution_state text:='none';
 policy_row beezio_ad_referral_private.policy%ROWTYPE;
BEGIN
 IF NOT NEW.ad_referral_snapshot_v1 THEN RETURN NEW; END IF;
 IF NEW.paypal_order_id IS NOT NULL OR NEW.paypal_capture_id IS NOT NULL OR NEW.created_at IS NULL OR NEW.total_cents<=0 THEN
  RAISE EXCEPTION 'Ad referral must freeze before provider order';
 END IF;
 SELECT * INTO STRICT policy_row FROM beezio_ad_referral_private.policy WHERE singleton FOR SHARE;
 SELECT count(*),(array_agg(p.id))[1] INTO merchant_count,merchant
 FROM public.profiles p WHERE p.user_id=NEW.owner_user_id;
 IF merchant_count<>1 OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=NEW.owner_user_id AND r.role::text='seller' AND r.is_active) THEN
  merchant:=NULL;attribution_state:='invalid-or-ambiguous';
 ELSE
  SELECT count(*),(array_agg(r.influencer_profile_id))[1] INTO prior_count,prior
  FROM public.influencer_referrals r WHERE r.recruited_profile_id IN(merchant,NEW.owner_user_id) AND r.recruited_role::text='seller'
   AND r.created_at<=NEW.created_at;
  permanent:=public.resolve_lifetime_affiliate_referrer(merchant,NEW.created_at);
  IF prior_count>1 OR (prior_count=1 AND prior IS NULL) OR (permanent IS NOT NULL AND prior IS NOT NULL AND permanent<>prior) THEN
   attribution_state:='invalid-or-ambiguous';
  ELSE
   candidate:=coalesce(permanent,prior);
   IF candidate IS NOT NULL THEN
    SELECT count(*),(array_agg(p.user_id))[1] INTO partner_count,partner_owner FROM public.profiles p WHERE p.id=candidate;
    SELECT count(*) INTO owner_count FROM public.profiles p WHERE p.user_id=partner_owner;
    IF partner_count<>1 OR partner_owner IS NULL OR owner_count<>1 OR partner_owner=NEW.owner_user_id OR candidate=merchant
     OR NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=partner_owner AND r.role::text IN('buyer','influencer') AND r.is_active) THEN
      candidate:=NULL;partner_owner:=NULL;attribution_state:='invalid-or-ambiguous';
    ELSE attribution_state:='valid-frozen';
    END IF;
   END IF;
  END IF;
 END IF;
 INSERT INTO beezio_ad_referral_private.snapshots(checkout_id,owner_user_id,merchant_profile_id,partner_profile_id,partner_user_id,attribution,
   frozen_at,policy_enabled,rate_basis_points,cost_policy_version,refund_policy_version,approval_reference,approved_at)
 VALUES(NEW.id,NEW.owner_user_id,merchant,candidate,partner_owner,attribution_state,NEW.created_at,
   coalesce(policy_row.enabled AND policy_row.approved_at<=NEW.created_at,false),
   policy_row.rate_basis_points,policy_row.cost_policy_version,policy_row.refund_policy_version,policy_row.approval_reference,policy_row.approved_at);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.freeze_ad_referral_snapshot_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER freeze_ad_referral_snapshot_v1 AFTER INSERT ON public.business_ad_checkouts
FOR EACH ROW EXECUTE FUNCTION public.freeze_ad_referral_snapshot_v1();

-- Record only an existing exact canonical provider event after trusted
-- checkout/capture/refund validation in the server. No positive accrual,
-- no payout, no refund execution. Signed duplicate replays are idempotent.
CREATE FUNCTION public.record_ad_referral_review_event(p_checkout uuid,p_env text,p_type text,p_provider_id text,p_expected_gross integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.business_ad_checkouts%ROWTYPE;s beezio_ad_referral_private.snapshots%ROWTYPE;
 l public.business_ad_ledger%ROWTYPE;prior beezio_ad_referral_private.review_events%ROWTYPE;
 adjusted bigint;reason_value text;
BEGIN
 SELECT * INTO STRICT c FROM public.business_ad_checkouts WHERE id=p_checkout FOR UPDATE;
 IF NOT c.ad_referral_snapshot_v1 THEN RETURN jsonb_build_object('skipped',true,'reason','historical-unmarked','payable_cents',0); END IF;
 SELECT * INTO STRICT s FROM beezio_ad_referral_private.snapshots WHERE checkout_id=c.id;
 IF s.owner_user_id IS DISTINCT FROM c.owner_user_id OR c.paypal_env IS DISTINCT FROM p_env OR nullif(c.paypal_order_id,'') IS NULL
  OR nullif(c.paypal_capture_id,'') IS NULL OR c.capture_started_at IS NULL OR p_expected_gross IS NULL OR p_expected_gross<=0
  OR p_type IS NULL OR p_type NOT IN('capture','refund','reversal') OR nullif(btrim(p_provider_id),'') IS NULL THEN
  RAISE EXCEPTION 'Unverified advertising referral event';
 END IF;
 SELECT * INTO STRICT l FROM public.business_ad_ledger WHERE paypal_env=p_env AND entry_type=p_type AND provider_id=p_provider_id;
 IF l.checkout_id IS DISTINCT FROM c.id OR l.amount_cents IS DISTINCT FROM p_expected_gross
  OR (p_type='capture' AND (p_provider_id IS DISTINCT FROM c.paypal_capture_id OR l.amount_cents IS DISTINCT FROM c.total_cents))
  OR (l.paypal_fee_cents IS NOT NULL AND (l.paypal_fee_cents<0 OR l.paypal_fee_cents>l.amount_cents))
  OR (l.net_cents IS NOT NULL AND (l.net_cents<0 OR l.net_cents>l.amount_cents))
  OR (l.paypal_fee_cents IS NOT NULL AND l.net_cents IS NOT NULL AND l.paypal_fee_cents+l.net_cents<>l.amount_cents) THEN
   RAISE EXCEPTION 'Advertising referral event identity or amount mismatch';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.business_ad_ledger e WHERE e.paypal_env=p_env AND e.checkout_id=c.id AND e.entry_type='capture'
  AND e.provider_id=c.paypal_capture_id AND e.amount_cents=c.total_cents) THEN RAISE EXCEPTION 'Original advertising capture missing'; END IF;
 SELECT coalesce(sum(e.amount_cents),0) INTO adjusted FROM public.business_ad_ledger e
 WHERE e.paypal_env=p_env AND e.checkout_id=c.id AND e.entry_type IN('refund','reversal');
 IF adjusted>c.total_cents THEN RAISE EXCEPTION 'Advertising adjustment exceeds captured amount'; END IF;
 SELECT * INTO prior FROM beezio_ad_referral_private.review_events WHERE paypal_env=p_env AND entry_type=p_type AND provider_id=p_provider_id;
 IF FOUND THEN
  IF prior.checkout_id<>c.id OR prior.gross_cents<>l.amount_cents THEN RAISE EXCEPTION 'Referral event replay changed identity or amount'; END IF;
  RETURN jsonb_build_object('review_only',true,'idempotent',true,'payable_cents',0,
    'reason',prior.reason,'provider_accounting_changed',prior.provider_net_cents IS DISTINCT FROM l.net_cents OR prior.provider_fee_cents IS DISTINCT FROM l.paypal_fee_cents);
 END IF;
 IF p_type IN('refund','reversal') THEN reason_value:=CASE WHEN adjusted=c.total_cents THEN 'full-adjustment-review' ELSE 'partial-adjustment-review' END;
 ELSIF s.attribution<>'valid-frozen' THEN reason_value:='no-valid-referral';
 ELSIF NOT s.policy_enabled OR s.rate_basis_points IS NULL OR s.cost_policy_version IS NULL OR s.refund_policy_version IS NULL OR s.approval_reference IS NULL THEN reason_value:='rate-or-policy-not-approved';
 ELSIF l.net_cents IS NULL OR l.paypal_fee_cents IS NULL THEN reason_value:='provider-net-unverified';
 ELSE reason_value:='awaiting-cleared-approved-cost-evidence'; END IF;
 INSERT INTO beezio_ad_referral_private.review_events(paypal_env,provider_id,entry_type,checkout_id,gross_cents,provider_fee_cents,provider_net_cents,total_adjusted_gross_cents,reason)
 VALUES(p_env,p_provider_id,p_type,c.id,l.amount_cents,l.paypal_fee_cents,l.net_cents,adjusted::integer,reason_value);
 RETURN jsonb_build_object('review_only',true,'idempotent',false,'payable_cents',0,'reason',reason_value);
END $$;
REVOKE ALL ON FUNCTION public.record_ad_referral_review_event(uuid,text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_ad_referral_review_event(uuid,text,text,text,integer) TO service_role;
COMMIT;
