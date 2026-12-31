import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContextMultiRole';
import type { ReferralAccountSummary } from '../../shared/referralAccountSummary';

const label = { pending: 'Pending hold', disputed: 'Dispute hold', ready: 'Recorded as ready', paid: 'Paid on qualifying orders', review: 'Needs review or reversed' } as const;
const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const date = (iso: string) => Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleDateString() : 'Date unavailable';
type State = { ownerId: string; loading: boolean; error?: boolean; summary?: ReferralAccountSummary };

export function ReferralReadOnlyStatusView({ summary }: { summary: ReferralAccountSummary }) {
  return <div className="space-y-4">
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {[['Referred shoppers', summary.referredShoppers], ['Referred businesses', summary.referredBusinesses], ['Qualifying orders', summary.qualifyingOrders]].map(([title, value]) =>
        <div key={title} className="rounded-xl border p-3"><dt className="text-sm text-slate-600">{title}</dt><dd className="text-2xl font-bold text-slate-950">{value}</dd></div>)}
    </dl>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(summary.balances).map(([status, value]) => <div key={status} className="rounded-lg border bg-slate-50 p-3">
        <dt className="text-sm font-semibold text-slate-700">{label[status as keyof typeof label]}</dt><dd className="text-lg font-bold">{money(value)}</dd>
      </div>)}
    </dl>
    {summary.paidBeforeReviewCents > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-slate-800">{money(summary.paidBeforeReviewCents)} was recorded as paid on orders that are now reversed or need verification. It is not included in qualifying earnings; existing transfer history is preserved.</p>}
    <h4 className="font-bold">Recent recorded referral activity</h4>
    {summary.recentActivity.length ? <ul className="divide-y rounded-xl border">
      {summary.recentActivity.map((item, index) => <li key={index} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>{date(item.recordedAt)} · {label[item.status]}{item.holdReleaseAt ? ' · Hold until ' + date(item.holdReleaseAt) : ''}</span><strong>{money(item.amountCents)}</strong></li>)}
    </ul> : <p className="text-sm text-slate-600">No recorded referral earnings yet. Signup or sharing alone does not create earnings.</p>}
    <p className="text-xs text-slate-600">The totals come from verified order and existing ledger records. Recent activity shows at most 25 entries. This view does not initiate payments.</p>
  </div>;
}

export default function ReferralReadOnlyStatus() {
  const { user, session } = useAuth();
  const ownerId = user?.id || '';
  const token = session?.access_token || '';
  const [state, setState] = useState<State>({ ownerId: '', loading: false });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!ownerId || !token) return;
    const controller = new AbortController();
    setState({ ownerId, loading: true });
    void (async () => {
      try {
        const result = await fetch('/.netlify/functions/referral-account-summary', {
          method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          cache: 'no-store', signal: controller.signal,
        });
        if (!result.ok) throw new Error('Unable to load referral account');
        const summary = await result.json() as ReferralAccountSummary;
        const values = ['pending','disputed','ready','paid','review'] as const;
        if (!summary || !summary.balances || !values.every(key => Number.isSafeInteger(summary.balances[key])) ||
          ![summary.referredShoppers,summary.referredBusinesses,summary.qualifyingOrders,summary.paidBeforeReviewCents].every(Number.isSafeInteger) ||
          !Array.isArray(summary.recentActivity)) throw new Error('Incomplete referral account');
        if (!controller.signal.aborted) setState({ ownerId, loading: false, summary });
      } catch {
        if (!controller.signal.aborted) setState({ ownerId, loading: false, error: true });
      }
    })();
    return () => controller.abort();
  }, [ownerId, token, reload]);

  const current = state.ownerId === ownerId ? state : null;
  return <section className="mt-6 space-y-3 rounded-xl border bg-white p-5" aria-label="Referral account status">
    <h3 className="text-lg font-bold">Referral account and earnings</h3>
    <p className="text-sm text-slate-700">Marketplace payments are paused in this release. Use your one personal invite link; no new marketplace payment rewards can be earned while checkout is paused. Without a valid prior referral, no new referral commission is owed. Signup, unpaid, cancelled and refunded or reversed transactions do not earn new rewards. Optional advertising referral rewards are not active; no rate has been approved. The view below preserves existing recorded history, not a cash-out button.</p>
    {!ownerId || !token ? <p role="status">Sign in to see your referral status.</p> :
      !current || current.loading ? <p role="status">Loading your referral activity…</p> :
      current.error || !current.summary ? <p role="status">Referral history is unavailable. No balance is shown. <button type="button" onClick={() => setReload(v => v + 1)} className="font-bold underline">Retry</button></p> :
      <ReferralReadOnlyStatusView summary={current.summary} />}
  </section>;
}
