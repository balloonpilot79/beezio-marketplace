import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { claimPlans, type ClaimPlan, type ClaimSummary } from '../../shared/directoryClaim';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { directoryClaimRequest } from '../utils/directoryClaimsClient';

type Claims = { claims: ClaimSummary[]; membership: { plan: ClaimPlan; paypal_status?: string }; billingAvailable: boolean; powerhouse: boolean };

export default function DirectoryClaimsDashboard() {
  const { loading, user, refreshProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [data, setData] = useState<Claims>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!user?.id) return;
    const request = new AbortController();
    directoryClaimRequest<Claims>('mine', { signal: request.signal })
      .then(result => { if (!request.signal.aborted) { setData(result); setError(''); } })
      .catch(reason => { if (!request.signal.aborted) setError(reason.message); });
    return () => request.abort();
  }, [user?.id, attempt]);

  if (!loading && !user) return <Navigate replace to={'/auth/login?' + new URLSearchParams({ next: location.pathname + location.search })} />;

  return <PublicLayout contentClassName="max-w-3xl">
    <h1 className="text-3xl font-bold">My business claims</h1>
    <p className="mt-3 text-slate-600">Track review, open your Beezio business tools, and manage your directory plan.</p>
    {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
    {!data && !error && <p role="status" className="mt-4">Loading your claims…</p>}
    <button type="button" className="bz-text-link mt-3" onClick={() => setAttempt(value => value + 1)}>Refresh status</button>
    {data && <div className="mt-5 space-y-4">
      <p>Directory plan: <strong>{claimPlans[data.membership.plan].name}</strong></p>
      {data.powerhouse ? <p role="status">Powerhouse tools are unlocked.</p> : <p>Your basic listing is free. Paid tools unlock only after PayPal confirms an active subscription.</p>}
      {!data.claims.length && <p>You have no business claims. <Link to="/stores" className="underline">Find your business</Link>.</p>}
      {data.claims.map(claim => <section key={claim.id} className="rounded-xl border p-4">
        <h2 className="text-xl font-semibold">{claim.business.listing.name}</h2>
        <p className="mt-2">{claim.status === 'pending' ? 'Awaiting ownership verification' : claim.status === 'approved' ? 'Claim approved' : 'Claim declined'}</p>
        {claim.status === 'pending' && <p className="text-sm text-slate-600">Requested plan: {claimPlans[claim.requested_plan].name}</p>}
        {claim.status === 'approved' && <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className="bz-button bz-button-gold" onClick={async () => {
            await refreshProfile();
            navigate('/business/community');
          }}>Open merchant dashboard</button>
          {data.powerhouse && <Link to="/business/products/add" className="bz-button bz-button-outline">Manage your catalog</Link>}
          {data.membership.plan !== 'free' || data.membership.paypal_status === 'SUSPENDED' ? (
            <a className="bz-button bz-button-outline" href="https://www.paypal.com/myaccount/autopay/">Manage PayPal billing</a>
          ) : <p className="w-full text-sm text-slate-600">Your basic listing is free. New paid upgrades are not open for purchase yet. <Link to="/pricing" className="bz-text-link">How pricing works</Link>.</p>}
        </div>}
      </section>)}
    </div>}
  </PublicLayout>;
}
