import { useEffect, useState, type FormEvent } from 'react';
import type { ClaimSummary } from '../../shared/directoryClaim';
import PublicLayout from '../components/layout/PublicLayout';
import { publicWebUrl } from '../../shared/publicWebUrl';
import { directoryClaimRequest } from '../utils/directoryClaimsClient';

export default function AdminDirectoryClaims() {
  const [claims, setClaims] = useState<ClaimSummary[]>();
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    directoryClaimRequest<{ claims: ClaimSummary[]; more: boolean }>('review', {
      params: new URLSearchParams({ page: String(page) }), signal: request.signal,
    }).then(data => { if (!request.signal.aborted) { setClaims(data.claims); setMore(data.more); } })
      .catch(reason => { if (!request.signal.aborted) setError(reason.message); });
    return () => request.abort();
  }, [page, attempt]);

  async function review(event: FormEvent<HTMLFormElement>, claim: string) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (busy || (action?.value !== 'approve' && action?.value !== 'reject')) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await directoryClaimRequest('review', {
        body: { claim, approve: action.value === 'approve', note: form.get('note') },
      });
      setAttempt(value => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not review this claim.');
    } finally { setBusy(false); }
  }

  return <PublicLayout contentClassName="max-w-3xl">
    <h1 className="text-3xl font-bold">Review business claims</h1>
    <p className="mt-3 text-slate-600">Verify the claimant through an independent business contact before granting access.</p>
    {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
    {!claims && !error && <p role="status" className="mt-4">Loading claims…</p>}
    {claims?.length === 0 && <p className="mt-4">No pending claims on this page.</p>}
    {claims?.map(claim => <section key={claim.id} className="mt-4 rounded-xl border p-4">
      <h2 className="text-xl font-semibold">{claim.business.listing.name}</h2>
      <p>{[claim.business.listing.address, claim.business.market].filter(Boolean).join(' · ')}</p>
      <p className="mt-2">Account email: {claim.contact_email}</p>
      {claim.business.listing.directory?.phone && <p>Published business phone: {claim.business.listing.directory.phone}</p>}
      {publicWebUrl(claim.business.listing.directory?.website) && (
        <a href={publicWebUrl(claim.business.listing.directory?.website)} className="bz-text-link">Published business website</a>
      )}
      <p className="mt-2 whitespace-pre-wrap">{claim.verification_details}</p>
      <form className="mt-4 space-y-3" onSubmit={event => void review(event, claim.id)}>
        <label className="block">How was the claim verified, or why was it declined?
          <textarea className="mt-1 w-full rounded-lg border p-3" name="note" minLength={12} maxLength={1500} required />
        </label>
        <div className="flex flex-wrap gap-3">
          <button type="submit" name="decision" value="approve" className="bz-button bz-button-gold" disabled={busy}>Approve and link business</button>
          <button type="submit" name="decision" value="reject" className="bz-button bz-button-outline" disabled={busy}>Decline claim</button>
        </div>
      </form>
    </section>)}
    <div className="mt-5 flex gap-4">
      {page > 0 && <button type="button" className="bz-text-link" onClick={() => setPage(value => value - 1)}>Previous</button>}
      {more && <button type="button" className="bz-text-link" onClick={() => setPage(value => value + 1)}>Next</button>}
    </div>
  </PublicLayout>;
}
