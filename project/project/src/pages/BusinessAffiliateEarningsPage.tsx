import ScoutKit from '../components/ScoutKit';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import { publicShareIdentity } from '../utils/shareAndEarnLinks';
import { copyTextToClipboard } from '../utils/clipboard';
import { cents, b2bSignupPath } from '../utils/businessBillingClient';
import { setPostAuthPath } from '../utils/storefrontScope';

type Earnings = { pending_cents: number; available_cents: number; paid_cents: number };
type View = 'balance' | 'pitch';

export default function BusinessAffiliateEarningsPage() {
  const { user, profile, loading } = useAuth();
  const [view, setView] = useState<View>('balance');
  const [balance, setBalance] = useState<Earnings>();
  const [failure, setFailure] = useState(false);
  const [message, setMessage] = useState('');
  const [refresh, setRefresh] = useState(0);
  const identity = profile && !profile.__is_fallback && (publicShareIdentity(profile.username) || publicShareIdentity(profile.referral_code) || publicShareIdentity(profile.id));
  const invite = identity ? SEARCH_ORIGIN + '/join-business?' + new URLSearchParams({ ref: identity }) : '';

  useEffect(() => {
    setBalance(undefined); setFailure(false);
    if (!user?.id) return;
    let dead = false;
    void (async () => {
      const { data, error } = await supabase.rpc('b2b_affiliate_earnings');
      if (dead) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row || !['pending_cents', 'available_cents', 'paid_cents'].every(key => Number.isSafeInteger(Number(row[key])) && Number(row[key]) >= 0)) {
        setFailure(true); return;
      }
      setBalance({ pending_cents: Number(row.pending_cents), available_cents: Number(row.available_cents), paid_cents: Number(row.paid_cents) });
    })().catch(() => { if (!dead) setFailure(true); });
    return () => { dead = true; };
  }, [user?.id, refresh]);

  async function copy(value: string) {
    const ok = await copyTextToClipboard(value);
    setMessage(ok ? 'Copied.' : 'Copy wasn’t available. Select the text to copy it manually.');
  }

  if (loading) return <PublicLayout><p role="status">Checking your account…</p></PublicLayout>;
  if (!user) return <PublicLayout contentClassName="max-w-3xl space-y-4">
    <h1 className="text-3xl font-bold">Affiliate earnings</h1>
    <p>Sign in to find your business referral link, see your PayPal payout balances, and get a quick pitch kit.</p>
    <div className="flex flex-wrap gap-3">
      <Link className="bz-button bz-button-gold" to="/auth/login?audience=business&next=%2Faffiliate">Sign in</Link>
      <Link className="bz-button bz-button-outline" to={b2bSignupPath('/affiliate')} onClick={() => setPostAuthPath('/affiliate')}>Join free</Link>
      <Link className="bz-text-link self-center" to="/affiliates">Learn about affiliate product promotion</Link>
    </div>
  </PublicLayout>;

  const disclosure = 'I may earn a commission if you make a qualifying Beezio payment.';
  const pitches = [
    ['Quick text', `Hi [Name], I thought Beezio could be useful for [Business]. You can start with a free local listing and see the optional upgrades before paying anything. ${disclosure} ${invite}`],
    ['Short direct message', `Hi [Name], do you have a public page where people in [Town] can find [Business]? Beezio lets you start a free listing. Paid tools vary by business type, and you choose whether to upgrade. ${disclosure} Here’s my link: ${invite}`],
    ['Follow-up', `Hi [Name], just following up on the Beezio listing link. No pressure. Start free, and compare paid plans only if the tools fit your business. ${disclosure} ${invite}`],
  ];

  return <PublicLayout contentClassName="max-w-5xl space-y-6">
    <header><h1 className="text-3xl font-bold">Affiliate earnings</h1>
      <p className="mt-2">Business referral earnings are tracked separately from product-level sales commissions.</p></header>
    <ScoutKit />
    <section className="bz-panel space-y-2 p-4" aria-labelledby="b2b-invite">
      <h2 id="b2b-invite" className="text-xl font-bold">Your business referral link</h2>
      {invite ? <div className="flex flex-wrap gap-2">
        <input readOnly aria-label="Your referral link" className="min-w-0 flex-1 rounded border p-2" value={invite} onFocus={e => e.currentTarget.select()} />
        <button className="bz-button bz-button-gold" type="button" onClick={() => void copy(invite)}>Copy link</button>
      </div> : <p>Your referral identity is not available yet.</p>}
      <p className="text-sm text-slate-600">Free signups do not earn a commission. Qualifying earnings follow payout rules, including refund and chargeback holds.</p>
    </section>
    <div aria-label="Earnings dashboard views" className="flex flex-wrap gap-3">
      <button type="button" aria-pressed={view === 'balance'} className="bz-button bz-button-outline" onClick={() => setView('balance')}>Balances</button>
      <button type="button" aria-pressed={view === 'pitch'} className="bz-button bz-button-outline" onClick={() => setView('pitch')}>Quick Pitch Kit</button>
    </div>
    {view === 'balance' ? <section className="space-y-3" aria-labelledby="b2b-balances">
      <h2 className="text-xl font-bold" id="b2b-balances">Business referral balances</h2>
      {failure ? <p role="alert">Balances could not be verified. No earnings are assumed.</p> : !balance ? <p role="status">Loading verified balances…</p> :
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="bz-panel p-4"><dt>Pending balance</dt><dd className="text-xl font-bold">{cents(balance.pending_cents)}</dd><p className="text-sm">Includes the 14-day refund and chargeback buffer.</p></div>
          <div className="bz-panel p-4"><dt>Available for PayPal payout</dt><dd className="text-xl font-bold">{cents(balance.available_cents)}</dd></div>
          <div className="bz-panel p-4"><dt>Paid out</dt><dd className="text-xl font-bold">{cents(balance.paid_cents)}</dd></div>
        </dl>}
      <button className="bz-button bz-button-outline" type="button" onClick={() => setRefresh(n => n + 1)}>Refresh balances</button>
      <div className="flex flex-wrap gap-4"><Link to="/earnings" className="bz-text-link">Marketplace product earnings</Link><Link to="/legal/payout-policy" className="bz-text-link">Read the payout policy</Link></div>
    </section> : <section className="space-y-3" aria-labelledby="b2b-kit">
      <h2 className="text-xl font-bold" id="b2b-kit">Quick Pitch Kit</h2>
      <p>Personalize the bracketed text. Disclose the referral and only message people where promotion is permitted.</p>
      {invite ? pitches.map(([title, body]) => <article className="bz-panel space-y-2 p-4" key={title}>
        <h3 className="font-bold">{title}</h3><p className="break-words">{body}</p>
        <button className="bz-button bz-button-outline" type="button" onClick={() => void copy(body)}>Copy {title.toLowerCase()}</button>
      </article>) : <p>Your pitch kit needs an active referral link.</p>}
    </section>}
    <p role="status" aria-live="polite">{message}</p>
  </PublicLayout>;
}
