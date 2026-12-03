ALTER TABLE public.payout_batches ADD COLUMN payout_kind text NOT NULL DEFAULT 'scheduled'
 CHECK (payout_kind IN ('scheduled','service_provider'));

CREATE FUNCTION public.order_payout_window_open(p_method text, p_order_id uuid, p_paid_at timestamptz)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path='' AS $$
 SELECT p_paid_at IS NOT NULL AND CASE WHEN p_method='service' THEN EXISTS (
  SELECT 1 FROM public.service_bookings b WHERE b.order_id=p_order_id
   AND b.status='completed' AND b.completed_at<=clock_timestamp()
   AND b.before_photo IS NOT NULL AND b.after_photo IS NOT NULL
 ) ELSE p_paid_at+interval '14 days'<=clock_timestamp() END
$$;
REVOKE ALL ON FUNCTION public.order_payout_window_open(text,uuid,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.enforce_service_payout_hold() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_complete timestamptz; v_hold timestamptz; v_provider boolean := false;
BEGIN
 SELECT CASE WHEN status='completed' AND before_photo IS NOT NULL AND after_photo IS NOT NULL
             THEN completed_at END INTO v_complete
 FROM public.service_bookings WHERE order_id=new.order_id;
 IF NOT FOUND THEN RETURN new; END IF;
 IF tg_table_name='order_money_ledger' THEN
  v_provider := new.payee_type::text='seller';
 ELSIF tg_table_name='payout_snapshots' THEN
  v_provider := new.payee_role::text='SELLER';
 END IF;
 v_hold := CASE
  WHEN v_complete IS NULL THEN '9999-01-01 00:00:00+00'::timestamptz
  WHEN v_provider THEN (((v_complete AT TIME ZONE 'America/Chicago')::date+1)::timestamp AT TIME ZONE 'America/Chicago')
  ELSE v_complete END;
 IF tg_table_name='order_money_ledger' THEN
  IF new.net_amount>0 THEN new.hold_until := v_hold; END IF;
 ELSE
  new.hold_release_at := v_hold;
 END IF;
 RETURN new;
END $$;


CREATE OR REPLACE FUNCTION public.reserve_normal_payout_credits(p_batch_id uuid) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE i record; v_ids uuid[]; v_total numeric; v_count integer:=0; v_kind text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('beezio-normal-payout-reservations'));
 SELECT payout_kind INTO v_kind FROM public.payout_batches WHERE id=p_batch_id AND status IN ('PREPARED','CREATED') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Batch is not available for reservation'; END IF;
 FOR i IN SELECT pi.*,l.order_id FROM public.payout_items pi JOIN public.payout_ledger l ON l.id=pi.ledger_id
  WHERE pi.payout_batch_id=p_batch_id ORDER BY pi.id FOR UPDATE OF pi LOOP
  SELECT array_agg(c.id),sum(c.net_amount) INTO v_ids,v_total FROM (
   SELECT m.id,m.net_amount FROM public.order_money_ledger m JOIN public.orders o ON o.id=m.order_id
   WHERE m.order_id=i.order_id AND m.payee_id=i.payee_user_id
    AND m.payee_type=CASE i.payee_role::text WHEN 'SELLER' THEN 'seller' WHEN 'PARTNER' THEN 'affiliate' ELSE 'influencer' END
    AND (i.order_money_ledger_id IS NULL OR m.id=i.order_money_ledger_id)
    AND m.status IN ('held','ready') AND m.payout_batch_id IS NULL AND m.net_amount>0 AND m.currency='USD'
    AND m.hold_until IS NOT NULL AND m.hold_until<=clock_timestamp()
    AND public.order_payout_window_open(o.fulfillment_method::text, o.id, o.paid_at)
    AND (v_kind='service_provider')=(o.fulfillment_method::text IS NOT DISTINCT FROM 'service' AND i.payee_role::text='SELLER')
    AND lower(o.payment_status::text) IN ('paid','completed') AND nullif(o.provider_capture_id,'') IS NOT NULL
    AND coalesce(o.dispute_status::text,'NONE')='NONE'
    AND lower(o.status::text) !~ '(refund|cancel|revers|fail|denied)'
    AND NOT EXISTS(SELECT 1 FROM public.disputes d WHERE d.order_id=o.id AND d.status IN ('open','investigating','awaiting_response'))
   ORDER BY m.id FOR UPDATE OF m
  ) c;
  IF v_ids IS NULL OR v_total<>i.amount THEN RAISE EXCEPTION 'Payout credits changed; rebuild batch'; END IF;
  UPDATE public.order_money_ledger SET payout_batch_id=p_batch_id,status='ready',updated_at=clock_timestamp() WHERE id=ANY(v_ids);
  v_count:=v_count+1;
 END LOOP;
 IF v_count=0 THEN RAISE EXCEPTION 'No payout items reserved'; END IF;
 RETURN v_count;
END $$;

CREATE OR REPLACE FUNCTION public.lock_normal_payout_submission(p_batch_id uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.payout_batches%rowtype; i record; v_total numeric; v_today date;
BEGIN
 SELECT * INTO b FROM public.payout_batches WHERE id=p_batch_id FOR UPDATE;
 IF b.id IS NULL OR b.status NOT IN ('PREPARED','CREATED') THEN RAISE EXCEPTION 'Batch is already submitted or requires reconciliation'; END IF;
 v_today:=(clock_timestamp() AT TIME ZONE 'America/Chicago')::date;
 IF b.payout_date IS DISTINCT FROM v_today OR (b.payout_kind='scheduled' AND NOT (extract(day from v_today)=15 OR v_today=(date_trunc('month',v_today)+interval '1 month - 1 day')::date)) THEN
  RAISE EXCEPTION 'Payouts can only be submitted on their scheduled payday';
 END IF;
 IF EXISTS(SELECT 1 FROM public.payout_items WHERE payout_batch_id=b.id GROUP BY payee_user_id,payee_role HAVING sum(amount)<5) THEN
  RAISE EXCEPTION 'Each payout role must meet the $5 minimum';
 END IF;
 FOR i IN SELECT pi.*,l.order_id
  FROM public.payout_items pi JOIN public.payout_ledger l ON l.id=pi.ledger_id
  WHERE pi.payout_batch_id=b.id ORDER BY l.order_id,pi.id FOR UPDATE OF pi LOOP
  PERFORM 1 FROM public.orders o WHERE o.id=i.order_id
   AND lower(o.payment_status::text) IN ('paid','completed') AND nullif(o.provider_capture_id,'') IS NOT NULL
   AND public.order_payout_window_open(o.fulfillment_method::text, o.id, o.paid_at)
   AND (b.payout_kind='service_provider')=(o.fulfillment_method::text IS NOT DISTINCT FROM 'service' AND i.payee_role::text='SELLER')
   AND coalesce(o.dispute_status::text,'NONE')='NONE' AND lower(o.status::text) !~ '(refund|cancel|revers|fail|denied)'
   AND NOT EXISTS(SELECT 1 FROM public.disputes d WHERE d.order_id=o.id AND d.status IN ('open','investigating','awaiting_response'))
   FOR UPDATE;
  IF NOT FOUND OR i.status NOT IN ('PREPARED','CREATED') THEN
   RAISE EXCEPTION 'Order is not eligible for payout'; END IF;
  PERFORM 1 FROM public.payout_ledger l WHERE l.id=i.ledger_id AND l.status='READY_TO_PAY'
   AND l.hold_release_at<=clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order is not eligible for payout'; END IF;
  PERFORM 1 FROM public.paypal_accounts a WHERE a.user_id=i.payee_user_id AND a.role=i.payee_role
   AND a.is_verified=true AND lower(btrim(a.paypal_email))=lower(btrim(i.recipient));
  IF NOT FOUND THEN RAISE EXCEPTION 'Payout account must be connected and verified'; END IF;
  SELECT sum(net_amount) INTO v_total FROM public.order_money_ledger
   WHERE payout_batch_id=b.id AND order_id=i.order_id AND payee_id=i.payee_user_id
   AND payee_type=CASE i.payee_role::text WHEN 'SELLER' THEN 'seller' WHEN 'PARTNER' THEN 'affiliate' ELSE 'influencer' END
   AND status='ready' AND hold_until IS NOT NULL AND hold_until<=clock_timestamp() AND currency='USD';
  IF v_total IS NULL OR v_total<>i.amount OR i.amount<=0 THEN RAISE EXCEPTION 'Reserved payout amount is inconsistent'; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.payout_items WHERE payout_batch_id=b.id) THEN RAISE EXCEPTION 'Batch is empty'; END IF;
 UPDATE public.payout_batches SET status='SUBMITTING',updated_at=clock_timestamp() WHERE id=b.id;
 UPDATE public.payout_items SET status='CREATED',updated_at=clock_timestamp() WHERE payout_batch_id=b.id AND status='PREPARED';
 RETURN jsonb_build_object('batch_id',b.id,'payout_date',b.payout_date);
END $$;

CREATE OR REPLACE FUNCTION public.release_normal_payout_holds() RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_count integer;
BEGIN
 UPDATE public.payout_ledger l SET status='READY_TO_PAY',updated_at=clock_timestamp()
 FROM public.orders o WHERE l.order_id=o.id AND l.status='PENDING_HOLD'
 AND l.hold_release_at<=clock_timestamp() AND public.order_payout_window_open(o.fulfillment_method::text, o.id, o.paid_at)
 AND lower(o.payment_status::text) IN ('paid','completed') AND nullif(o.provider_capture_id,'') IS NOT NULL
 AND coalesce(o.dispute_status::text,'NONE')='NONE' AND lower(o.status::text) !~ '(refund|cancel|revers|fail|denied)'
 AND NOT EXISTS(SELECT 1 FROM public.disputes d WHERE d.order_id=o.id AND d.status IN ('open','investigating','awaiting_response'));
 GET DIAGNOSTICS v_count=ROW_COUNT;
 UPDATE public.payout_snapshots s SET status='READY_TO_PAY',updated_at=clock_timestamp()
 FROM public.payout_ledger l WHERE s.ledger_id=l.id AND l.status='READY_TO_PAY' AND s.status='PENDING_HOLD' AND s.hold_release_at<=clock_timestamp();
 UPDATE public.order_money_ledger m SET status='ready',updated_at=clock_timestamp()
 FROM public.orders o,public.payout_ledger l
 WHERE m.order_id=o.id AND l.order_id=o.id AND l.status='READY_TO_PAY' AND m.status='held'
 AND m.hold_until<=clock_timestamp() AND public.order_payout_window_open(o.fulfillment_method::text, o.id, o.paid_at)
 AND lower(o.payment_status::text) IN ('paid','completed') AND coalesce(o.dispute_status::text,'NONE')='NONE'
 AND lower(o.status::text) !~ '(refund|cancel|revers|fail|denied)'
 AND NOT EXISTS(SELECT 1 FROM public.disputes d WHERE d.order_id=o.id AND d.status IN ('open','investigating','awaiting_response'));
 RETURN v_count;
END $$;


-- Recalculate unpaid credits from bookings that were already confirmed.
UPDATE public.payout_ledger l SET hold_release_at=l.hold_release_at
 FROM public.service_bookings b WHERE l.order_id=b.order_id AND b.status='completed'
 AND l.status IN ('PENDING_HOLD','READY_TO_PAY');
UPDATE public.payout_snapshots s SET hold_release_at=s.hold_release_at
 FROM public.service_bookings b WHERE s.order_id=b.order_id AND b.status='completed'
 AND s.status IN ('PENDING_HOLD','READY_TO_PAY');
UPDATE public.order_money_ledger m SET hold_until=m.hold_until
 FROM public.service_bookings b WHERE m.order_id=b.order_id AND b.status='completed'
 AND m.net_amount>0 AND m.payout_batch_id IS NULL AND m.status IN ('held','ready');
