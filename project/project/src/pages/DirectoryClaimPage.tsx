import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import PoweredByBeezioBadge from '../components/PoweredByBeezioBadge';
import ActivityShareButton from '../components/ActivityShareButton';
import ShareAndEarn from '../components/ShareAndEarn';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { directoryClaimRequest } from '../utils/directoryClaimsClient';
import { publicWebUrl } from '../../shared/publicWebUrl';
import { setPostAuthPath } from '../utils/storefrontScope';

const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-3';

export default function DirectoryClaimPage() {
  const [query] = useSearchParams();
  const location = useLocation();
  const { state, city, businessSlug } = useParams();
  const params = new URLSearchParams(query);
  if (state && city && businessSlug) {
    params.set('market', city.toLowerCase() + '-' + state.toLowerCase());
    params.set('listing', businessSlug);
  }
  const listingQuery = params.toString();
  const { user, loading } = useAuth();
  const [listing, setListing] = useState<{ name: string; address: string; city: string; state: string; category: string; page: number; directory?: { category?: string; phone?: string; website?: string } }>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const resolved = new URLSearchParams(listingQuery);
  if (listing) {
    resolved.set('category', listing.category);
    resolved.set('page', String(listing.page));
  }
  const next = '/business/claim?' + resolved.toString();
  const signup = '/signup?' + new URLSearchParams({ intent: 'community', next, city: listing?.city || '', state: listing?.state || '' });
  const login = '/auth/login?' + new URLSearchParams({ audience: 'business', next });
  const website = publicWebUrl(listing?.directory?.website);
  const phone = /^1?\d{10}$/.test(listing?.directory?.phone || '') ? listing?.directory?.phone : undefined;
  const backTo = '/stores?' + new URLSearchParams({ city: listing?.city || '', state: listing?.state || '', scope: 'local' });
  useEffect(() => {
    const request = new AbortController();
    directoryClaimRequest<{ listing: NonNullable<typeof listing> }>('listing', { params: new URLSearchParams(listingQuery + (businessSlug ? '&stable=1' : '')), signal: request.signal })
      .then(result => { if (!request.signal.aborted) { setListing(result.listing); setError(''); } })
      .catch(reason => { if (!request.signal.aborted) setError(reason.message); });
    return () => request.abort();
  }, [listingQuery, businessSlug]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !listing) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await directoryClaimRequest('submit', {
        body: { ...Object.fromEntries(resolved), ref: params.get('ref') || localStorage.getItem('bz_ref'), plan: 'free', authorized: form.get('authorized') === 'on', details: form.get('details') },
      });
      trackVisitorAction('business_claim_submitted');
      setStatus('Your claim was submitted. You can track it while Beezio verifies ownership.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit your claim.');
    } finally { setBusy(false); }
  }

  return <PublicLayout contentClassName="max-w-4xl">
    <Link to={backTo} className="bz-text-link">Back to businesses</Link>
    <h1 className="mt-4 text-3xl font-bold">{businessSlug && listing ? listing.name : 'Claim This Business Free'}</h1>
    {businessSlug && listing?.directory?.category && <p className="mt-2">{listing.directory.category}</p>}
    {listing && <p className="mt-2"><strong>{listing.name}</strong> · {[listing.address, listing.city, listing.state].filter(Boolean).join(', ')}</p>}
    {businessSlug && (website || phone) && <div className="mt-3 flex flex-wrap gap-4">
      {website && <a className="bz-text-link" href={website} target="_blank" rel="noopener noreferrer">Official website</a>}
      {phone && <a className="bz-text-link" href={`tel:${phone}`}>Call business</a>}
    </div>}
    {businessSlug && listing && <h2 className="mt-5 text-xl font-semibold">Claim This Business Free</h2>}
    {!listing && !error && <p role="status" className="mt-3">Loading listing…</p>}
    {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
    {status ? <div className="mt-5 space-y-3">
      <p role="status">{status}</p>
      <Link to="/business/claims" className="bz-button bz-button-gold">Track my claim</Link>
    </div> : <>
      <p className="mt-4 text-slate-600">The request takes about a minute. We verify ownership before enabling your dashboard.</p>
      <p className="mt-2 text-sm text-slate-600">Your free profile includes your business name, address, phone, hours, category, and a contact or website link. No credit card or PayPal account is required.</p>
      <form onSubmit={submit} className="mt-5 space-y-5">
        {!loading && !user && <div className="space-y-2"><p className="text-sm text-slate-600">Already have a Beezio account? Sign in to claim with that account. You do not need a second account.</p><div className="flex flex-wrap gap-3">
          <Link to={login} onClick={()=>trackVisitorAction('business_claim_start')} className="bz-button bz-button-gold">Sign in to claim</Link>
          <Link to={signup} onClick={() => {trackVisitorAction('business_claim_start');setPostAuthPath(next)}} className="bz-button bz-button-outline">Create a Beezio account</Link>
        </div></div>}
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
          <button className="bz-button bz-button-gold" type="submit" disabled={busy}>{busy ? 'Submitting…' : 'Submit free claim'}</button>
        </div>}
      </form>
    </>}
    {listing && state && city && businessSlug && <div className="mt-8 space-y-3 border-t pt-4">
      <ActivityShareButton path={location.pathname + '?' + new URLSearchParams({category:listing.category,page:String(listing.page)})} title={listing.name} />
      <ShareAndEarn targetPath={location.pathname + location.search} title={listing.name} />
      <PoweredByBeezioBadge />
    </div>}
  </PublicLayout>;
}
