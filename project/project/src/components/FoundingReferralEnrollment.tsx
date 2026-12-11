import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

const TERMS_VERSION = 'launch-v1';
type Status = { enrollment_open: boolean; terms_version: string | null; enrolled_at: string | null };

export default function FoundingReferralEnrollment() {
  const [status, setStatus] = useState<Status | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let stale = false;
    void (async () => {
      try {
        const { data, error: statusError } = await supabase.rpc('founding_referral_enrollment_status');
        if (!stale && !statusError && Array.isArray(data) && data.length === 1) setStatus(data[0]);
      } catch {
        // Fail closed: no enrollment controls without fresh server status.
      }
    })();
    return () => { stale = true; };
  }, []);

  if (!status) return null;
  if (status.enrolled_at) {
    return <section className="mb-4 rounded-xl border bg-white p-4" aria-label="Founding referrals">
      <h2 className="font-semibold">Founding referrals</h2>
      <p>You’re enrolled. Closing enrollment to new members does not remove your eligibility on qualifying orders.</p>
    </section>;
  }
  if (!status.enrollment_open || status.terms_version !== TERMS_VERSION) return null;

  const enroll = async () => {
    if (!consent || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      const { data, error: enrollmentError } = await supabase.rpc('enroll_founding_referral', { p_terms_version: TERMS_VERSION });
      if (enrollmentError || typeof data !== 'string' || !data) throw new Error('Enrollment not confirmed');
      setStatus({ ...status, enrolled_at: data });
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return <section className="mb-4 space-y-3 rounded-xl border bg-white p-4" aria-label="Founding referrals">
    <h2 className="font-semibold">Founding referrals</h2>
    <p>Earn $1 per qualifying paid order when an otherwise unattributed buyer qualifies through their first purchase from your store, including eligible later orders at other Beezio stores.</p>
    <p>Enrollment is limited. Once enrolled, you retain eligibility when signups close. Existing referrals are not reassigned. Self-purchases, fraud, and refunded orders do not qualify; pending earnings aren’t a cleared payout.</p>
    <label className="flex items-start gap-2">
      <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
      <span>I agree to join under the founding referral terms above.</span>
    </label>
    <button type="button" disabled={!consent || busy} onClick={() => void enroll()}
      className="rounded-lg bg-yellow-300 px-3 py-2 font-medium disabled:opacity-50">
      {busy ? 'Joining…' : 'Join founding referrals'}
    </button>
    {error && <p role="alert">Enrollment wasn’t confirmed. Reload to check your status before trying again.</p>}
  </section>;
}
