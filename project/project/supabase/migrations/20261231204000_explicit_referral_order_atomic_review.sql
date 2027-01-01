-- SOURCE-ONLY REVIEW. New explicit V3 cohort only; no historical data rewrite.
BEGIN;
ALTER TABLE public.orders ADD COLUMN explicit_referral_snapshot_v1 boolean NOT NULL DEFAULT false;
ALTER TABLE public.orders ADD CONSTRAINT explicit_referral_snapshot_v1_scope CHECK (
  NOT explicit_referral_snapshot_v1 OR (coalesce(marketplace_pricing_version,'')='marketplace-order-v3' AND NOT coalesce(founding_auto_attribution_v1,false)));
CREATE FUNCTION public.guard_explicit_referral_snapshot_v1()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.explicit_referral_snapshot_v1 IS DISTINCT FROM OLD.explicit_referral_snapshot_v1 THEN
      RAISE EXCEPTION 'Explicit referral snapshot scope is immutable';
    END IF;
  ELSIF NEW.explicit_referral_snapshot_v1 AND current_user NOT IN ('postgres','service_role','supabase_admin') THEN
    RAISE EXCEPTION 'Only payment server may freeze explicit referral scope';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_explicit_referral_snapshot_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER explicit_referral_snapshot_v1_scope BEFORE INSERT OR UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.guard_explicit_referral_snapshot_v1();

-- Keep the historical implementation byte-for-byte (move its OID into a
-- closed schema). Public legacy RPC retains its exact signature and grants
-- but refuses a marked cohort, so an old direct caller cannot bypass the
-- explicit atomic wrapper. Historical callers use the unchanged function.
CREATE SCHEMA beezio_explicit_referral_private;
REVOKE ALL ON SCHEMA beezio_explicit_referral_private FROM PUBLIC,anon,authenticated,service_role;
ALTER FUNCTION public.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb)
  SET SCHEMA beezio_explicit_referral_private;
REVOKE ALL ON FUNCTION beezio_explicit_referral_private.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.record_paypal_order_finalization(
  p_order_id uuid,p_provider_order_id text,p_provider_capture_id text,p_paid_at timestamptz,
  p_currency text,p_hold_release_at timestamptz,p_order_totals jsonb,p_ledger_totals jsonb,p_snapshots jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
  SELECT * INTO STRICT o FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF o.explicit_referral_snapshot_v1 THEN RAISE EXCEPTION 'Marked explicit V3 order requires atomic finalizer'; END IF;
  RETURN beezio_explicit_referral_private.record_paypal_order_finalization(p_order_id,p_provider_order_id,p_provider_capture_id,p_paid_at,
    p_currency,p_hold_release_at,p_order_totals,p_ledger_totals,p_snapshots);
END $$;
REVOKE ALL ON FUNCTION public.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb) TO service_role;

-- The canonical receipt, payout snapshot and money rows of a new marked
-- order are posted in one transaction under the SAME order row lock.
-- Existing legacy finalizer is called only inside this locked wrapper;
-- this wrapper does not touch legacy cohort rows or provider resources.
CREATE FUNCTION public.record_explicit_v3_finalization(
  p_order_id uuid,p_provider_order_id text,p_provider_capture_id text,p_paid_at timestamptz,
  p_currency text,p_hold_release_at timestamptz,p_order_totals jsonb,p_ledger_totals jsonb,p_snapshots jsonb,p_money_rows jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.orders%ROWTYPE; receipt jsonb; expected_count integer; expected_reward numeric;
BEGIN
  SELECT * INTO STRICT o FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT o.explicit_referral_snapshot_v1 OR o.marketplace_pricing_version<>'marketplace-order-v3' OR o.founding_auto_attribution_v1 THEN
    RAISE EXCEPTION 'Not explicit V3 order';
  END IF;
  IF lower(coalesce(o.status::text,'')) ~ 'refund|revers|cancel|void|declin|fail|denied|chargeback|disput'
     OR lower(coalesce(o.payment_status::text,'')) ~ 'refund|revers|cancel|void|declin|fail|denied|chargeback|disput'
     OR lower(coalesce(o.dispute_status::text,'')) IN ('open','lost','pending') THEN
    RETURN jsonb_build_object('review_required',true,'review_reason','terminal-or-disputed-order');
  END IF;
  IF p_provider_order_id IS DISTINCT FROM o.provider_order_id
     OR nullif(btrim(p_provider_order_id),'') IS NULL OR nullif(btrim(p_provider_capture_id),'') IS NULL
     OR (o.provider_capture_id IS NOT NULL AND p_provider_capture_id IS DISTINCT FROM o.provider_capture_id)
     OR upper(coalesce(o.payment_provider::text,'')) <> 'PAYPAL' OR upper(coalesce(p_currency,'')) <> 'USD'
     OR upper(coalesce(o.currency,'')) <> 'USD' OR p_paid_at IS NULL
     OR o.total_charged IS NULL OR o.total_charged<=0 OR (p_order_totals->>'total_charged')::numeric IS DISTINCT FROM o.total_charged
     OR p_hold_release_at IS NULL OR p_hold_release_at < p_paid_at + interval '14 days' THEN
    RAISE EXCEPTION 'Explicit V3 immutable payment mismatch';
  END IF;
  -- Serialize possible duplicate capture identities between different orders.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('explicit-v3:'||p_provider_capture_id,0));
  IF EXISTS (SELECT 1 FROM public.orders x WHERE x.id<>o.id AND x.provider_capture_id=p_provider_capture_id) THEN
    RAISE EXCEPTION 'Capture is assigned to another order';
  END IF;

  IF jsonb_typeof(p_money_rows) IS DISTINCT FROM 'array' OR jsonb_typeof(p_snapshots) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Missing explicit canonical accounting';
  END IF;
  expected_count:=jsonb_array_length(p_money_rows);
  IF expected_count<1 OR expected_count>1000 OR jsonb_array_length(p_snapshots)<1 THEN
    RAISE EXCEPTION 'Invalid explicit canonical accounting size';
  END IF;
  expected_reward:=(CASE WHEN o.marketplace_buyer_referrer_id IS NULL THEN 0 ELSE 1 END)
    +(CASE WHEN o.marketplace_seller_referrer_id IS NULL THEN 0 ELSE 0.50 END);
  IF (p_ledger_totals->>'influencer_earnings')::numeric IS DISTINCT FROM expected_reward
    OR EXISTS(SELECT 1 FROM jsonb_to_recordset(p_snapshots) AS y(payee_user_id uuid,payee_role text,amount numeric,provider_order_id text,provider_capture_id text,status text)
      WHERE y.provider_order_id IS DISTINCT FROM p_provider_order_id OR y.provider_capture_id IS DISTINCT FROM p_provider_capture_id
        OR y.status IS DISTINCT FROM 'PENDING_HOLD'
        OR (y.payee_role='INFLUENCER' AND (y.payee_user_id IS NULL OR y.amount IS NULL OR y.amount<=0
          OR y.payee_user_id NOT IN(SELECT id FROM public.profiles WHERE id IN(o.marketplace_buyer_referrer_id,o.marketplace_seller_referrer_id))
          OR y.amount IS DISTINCT FROM ((CASE WHEN y.payee_user_id=o.marketplace_buyer_referrer_id THEN 1 ELSE 0 END)+(CASE WHEN y.payee_user_id=o.marketplace_seller_referrer_id THEN 0.50 ELSE 0 END)))))
    OR (SELECT coalesce(sum(y.amount),0) FROM jsonb_to_recordset(p_snapshots) AS y(payee_role text,amount numeric) WHERE y.payee_role='INFLUENCER')<>expected_reward
    OR (SELECT coalesce(sum(y.net_amount),0) FROM jsonb_to_recordset(p_money_rows) AS y(payee_type text,net_amount numeric) WHERE y.payee_type='influencer')<>expected_reward THEN
    RAISE EXCEPTION 'Explicit V3 referral amount does not match frozen slots';
  END IF;
  -- An immutable prior receipt cannot be repaired against a different
  -- amount/payee/capture. Settled rows and existing rights remain unchanged.
  IF EXISTS (
    SELECT 1 FROM public.payout_snapshots x
    WHERE x.order_id=o.id AND (x.status::text IN ('PAID','READY_TO_PAY','ON_HOLD_DISPUTE','CANCELED')
      OR NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_snapshots) AS y(payee_user_id uuid,payee_role text,amount numeric,provider_capture_id text)
        WHERE y.payee_user_id=x.payee_user_id AND y.payee_role=x.payee_role::text AND y.amount=x.amount AND y.provider_capture_id=x.provider_capture_id))
  ) THEN
    RETURN jsonb_build_object('review_required',true,'review_reason','settled-or-mismatched-existing-snapshot');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_money_rows) AS y(
    source_key text,order_id uuid,order_item_id uuid,payee_type text,payee_id uuid,currency text,gross_amount numeric,net_amount numeric,status text,hold_until timestamptz,provider text,provider_order_id text,provider_capture_id text,metadata jsonb)
    WHERE y.order_id IS DISTINCT FROM o.id OR nullif(y.source_key,'') IS NULL
      OR y.provider_order_id IS DISTINCT FROM p_provider_order_id OR y.provider_capture_id IS DISTINCT FROM p_provider_capture_id
      OR y.currency IS DISTINCT FROM 'USD' OR y.provider IS DISTINCT FROM 'paypal'
      OR y.status IS NULL OR y.status NOT IN ('held','tracked') OR y.gross_amount IS NULL OR y.net_amount IS NULL
      OR y.payee_type IS NULL OR y.payee_type NOT IN ('seller','affiliate','influencer','beezio','tax','shipping','processor_fee')
      OR (y.payee_type='influencer' AND (y.payee_id IS NULL OR y.payee_id NOT IN (
        SELECT id FROM public.profiles WHERE id IN (o.marketplace_buyer_referrer_id,o.marketplace_seller_referrer_id)))) ) THEN
    RAISE EXCEPTION 'Explicit V3 canonical money row mismatch';
  END IF;
  IF (SELECT count(DISTINCT x.source_key) FROM jsonb_to_recordset(p_money_rows) AS x(source_key text))<>expected_count THEN
    RAISE EXCEPTION 'Duplicate explicit V3 money source';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_money_rows) AS y(payee_type text,payee_id uuid,net_amount numeric)
      WHERE y.payee_type='influencer' GROUP BY y.payee_id HAVING sum(y.net_amount) IS DISTINCT FROM
        ((CASE WHEN y.payee_id=o.marketplace_buyer_referrer_id THEN 1 ELSE 0 END)+(CASE WHEN y.payee_id=o.marketplace_seller_referrer_id THEN 0.50 ELSE 0 END)))
    OR (SELECT count(DISTINCT (y.payee_user_id,y.payee_role)) FROM jsonb_to_recordset(p_snapshots) AS y(payee_user_id uuid,payee_role text))<>jsonb_array_length(p_snapshots) THEN
    RAISE EXCEPTION 'Explicit V3 duplicate or mismatched payee';
  END IF;
  -- Full legacy canonical function executes inside this transaction and held lock.
  receipt:=beezio_explicit_referral_private.record_paypal_order_finalization(o.id,p_provider_order_id,p_provider_capture_id,p_paid_at,
    p_currency,p_hold_release_at,p_order_totals,p_ledger_totals,p_snapshots);
  -- Existing shipped/fulfilled state is restored before the lock releases.
  IF lower(coalesce(o.status::text,'')) IN ('processing','shipped','delivered','fulfilled') THEN
    UPDATE public.orders SET status=o.status WHERE id=o.id;
  END IF;
  INSERT INTO public.order_money_ledger(source_key,order_id,order_item_id,payee_type,payee_id,currency,
    gross_amount,net_amount,status,hold_until,provider,provider_order_id,provider_capture_id,metadata)
  SELECT y.source_key,y.order_id,y.order_item_id,y.payee_type,y.payee_id,y.currency,
    y.gross_amount,y.net_amount,y.status,y.hold_until,y.provider,y.provider_order_id,y.provider_capture_id,coalesce(y.metadata,'{}'::jsonb)
  FROM jsonb_to_recordset(p_money_rows) AS y(source_key text,order_id uuid,order_item_id uuid,payee_type text,payee_id uuid,currency text,gross_amount numeric,net_amount numeric,status text,hold_until timestamptz,provider text,provider_order_id text,provider_capture_id text,metadata jsonb)
  ON CONFLICT(source_key) DO NOTHING;
  -- Do not overwrite an existing ledger row (including actual paid/reversed
  -- status); mismatched monetary identity rolls back the entire transaction.
  IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_money_rows) AS y(source_key text,order_id uuid,order_item_id uuid,payee_type text,payee_id uuid,currency text,gross_amount numeric,net_amount numeric,provider_order_id text,provider_capture_id text)
     LEFT JOIN public.order_money_ledger x ON x.source_key=y.source_key
     WHERE x.id IS NULL OR x.order_id IS DISTINCT FROM y.order_id OR x.order_item_id IS DISTINCT FROM y.order_item_id
       OR x.payee_type IS DISTINCT FROM y.payee_type OR x.payee_id IS DISTINCT FROM y.payee_id
       OR x.currency IS DISTINCT FROM y.currency OR x.gross_amount IS DISTINCT FROM y.gross_amount OR x.net_amount IS DISTINCT FROM y.net_amount
       OR x.provider_order_id IS DISTINCT FROM y.provider_order_id OR x.provider_capture_id IS DISTINCT FROM y.provider_capture_id) THEN
    RAISE EXCEPTION 'Existing canonical money evidence differs; review required';
  END IF;
  RETURN coalesce(receipt,'{}'::jsonb)||jsonb_build_object('money_row_count',expected_count);
END $$;
REVOKE ALL ON FUNCTION public.record_explicit_v3_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.record_explicit_v3_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb,jsonb) TO service_role;
COMMIT;
