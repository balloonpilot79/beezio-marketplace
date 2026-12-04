import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { claimPlans, isClaimPlan, type ClaimPlan } from '../../shared/directoryClaim';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { directoryClaimRequest } from '../utils/directoryClaimsClient';
import { setPostAuthPath } from '../utils/storefrontScope';

const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-3';

export default function DirectoryClaimPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const { user, loading } = useAuth();
  const [plan, setPlan] = useState<ClaimPlan>('free');
  const [listing, setListing] = useState<{ name: string; address: string; city: string; state: string }>();
  const [billingAvailable, setBillingAvailable] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = location.pathname + location.search;
  const login = '/auth/login?' + new URLSearchParams({ audience: 'business', next });
  const backTo = '/stores?' + new URLSearchParams({ city: listing?.city || '', state: listing?.state || '', scope: 'local' });
  useEffect(() => {
    const request = new AbortController();
    directoryClaimRequest<{ listing: NonNullable<typeof listing>; billingAvailable: boolean }>('listing', { params, signal: request.signal })
      .then(result => { if (!request.signal.aborted) { setListing(result.listing); setBillingAvailable(result.billingAvailable); setError(''); } })
      .catch(reason => { if (!request.signal.aborted) setError(reason.message); });
    return () => request.abort();
  }, [params]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !listing) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await directoryClaimRequest('submit', {
        body: { ...Object.fromEntries(params), ref: params.get('ref') || localStorage.getItem('bz_ref'), plan, authorized: form.get('authorized') === 'on', details: form.get('details') },
      });
      setStatus('Your claim was submitted. You can track it while Beezio verifies ownership.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit your claim.');
    } finally { setBusy(false); }
  }

  return <PublicLayout contentClassName="max-w-4xl">
    <Link to={backTo} className="bz-text-link">Back to businesses</Link>
    <h1 className="mt-4 text-3xl font-bold">Claim this business</h1>
    {listing && <p className="mt-2"><strong>{listing.name}</strong> · {[listing.address, listing.city, listing.state].filter(Boolean).join(', ')}</p>}
    {!listing && !error && <p role="status" className="mt-3">Loading listing…</p>}
    {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
    {status ? <div className="mt-5 space-y-3">
      <p role="status">{status}</p>
      <Link to="/business/claims" className="bz-button bz-button-gold">Track my claim</Link>
    </div> : <>
      <p className="mt-4 text-slate-600">The request takes about a minute. We verify ownership before enabling your dashboard.</p>
      <p className="mt-2 text-sm text-slate-600">{billingAvailable
        ? 'Choose a plan now and upgrade after approval.'
        : 'Free claims are open. You can indicate interest in a paid plan while PayPal billing is being set up.'}</p>
      <form onSubmit={submit} className="mt-5 space-y-5">
        <fieldset>
          <legend className="mb-3 text-xl font-semibold">Compare plans</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(claimPlans) as ClaimPlan[]).map(key => {
              const option = claimPlans[key];
              return <label key={key} className={`block rounded-xl border p-4 ${plan === key ? 'border-amber-500 bg-amber-50' : 'border-slate-200 bg-white'}`}>
                <span className="flex items-center gap-2 font-semibold">
                  <input type="radio" name="plan" value={key} checked={plan === key}
                    onChange={event => { if (isClaimPlan(event.target.value)) setPlan(event.target.value); }} />
                  {option.name}
                </span>
                <span className="my-2 block text-xl font-bold">${option.price}/mo</span>
                <ul className="space-y-1 text-sm text-slate-700">{option.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
              </label>;
            })}
          </div>
        </fieldset>
        {!loading && !user && <div className="flex flex-wrap gap-3">
          <Link to={login} className="bz-button bz-button-gold">Sign in to claim</Link>
          <Link to="/signup" onClick={() => setPostAuthPath(next)} className="bz-button bz-button-outline">Create a Beezio account</Link>
        </div>}
        {user && listing && <div className="max-w-xl space-y-4">
          <label className="block">
            How can Beezio verify that you represent this business?
            <textarea name="details" className={field} rows={3} minLength={12} maxLength={1500} required
              placeholder="For example, your role and how we can reach you through the business’s public contact information." />
          </label>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" name="authorized" required />
            I own this business or am authorized to manage its listing.
          </label>
          <button className="bz-button bz-button-gold" type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit claim'}</button>
        </div>}
      </form>
    </>}
  </PublicLayout>;
}
