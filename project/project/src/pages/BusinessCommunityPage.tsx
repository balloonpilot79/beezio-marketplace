import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import { directoryCategories } from '../../shared/classifiedListings';
import { followingStates } from '../../shared/following';
import { BusinessGiveawayClaim } from '../components/BusinessGiveawayClaim';
import ActivityShareButton from '../components/ActivityShareButton';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { readDirectoryLocation } from '../utils/directoryLocation';
import { supabase } from '../lib/supabase';

type Update = { id: string; title: string; status: 'approved' | 'review' | 'removed' };
type Page = { slug: string | null; name: string; directory: BusinessDirectoryListing | null; updates: Update[] };
const field = 'w-full rounded-lg border border-slate-300 p-2';
const panel = 'space-y-3 rounded-xl border bg-white p-5';

async function communityRequest<T>(action: string, body?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again to manage your business page.');
  const response = await fetch('/.netlify/functions/business-community?action=' + action, {
    method: body ? 'POST' : 'GET', signal,
    headers: { Authorization: 'Bearer ' + data.session.access_token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Your changes could not be saved. Try again.');
  return result;
}

export default function BusinessCommunityPage() {
  const [params] = useSearchParams();
  const { user, profile } = useAuth();
  const composingDeal = params.get('compose') === 'deal';
  const metadata = user?.user_metadata;
  const area = readDirectoryLocation(params) || readDirectoryLocation(new URLSearchParams(), {
    city: metadata?.city || profile?.city,
    state: metadata?.state || profile?.state,
    zip_code: metadata?.zip_code || profile?.zip_code,
  });
  const [page, setPage] = useState<Page>();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [latest, setLatest] = useState<Update>();
  useEffect(() => {
    const request = new AbortController();
    communityRequest<Page>('page', undefined, request.signal).then(value => {
      if (!request.signal.aborted) setPage(value);
    }).catch(reason => {
      if (!request.signal.aborted) setError(reason.message);
    });
    return () => request.abort();
  }, [refresh]);

  async function write(action: string, data: Record<string, unknown>) {
    setBusy(true);
    setStatus('');
    setError('');
    try {
      const result = await communityRequest<{ id?: string }>(action, data);
      setStatus(action === 'page' ? 'Your business page is published.' : action === 'remove' ? 'Update removed.' : 'Your update is live. Share it with your customers.');
      if (action === 'publish' && result.id) setLatest({ id: result.id, title: String(data.title), status: 'approved' });
      if (action === 'remove' && data.id === latest?.id) setLatest(undefined);
      setRefresh(value => value + 1);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your changes could not be saved.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await write(action, Object.fromEntries(new FormData(form))) && action === 'publish') form.reset();
  }

  return <PublicLayout contentClassName="max-w-3xl">
    <div className="space-y-5">
      <h1 className="text-3xl font-bold">{composingDeal ? 'Post a Deal' : 'Put your business on Beezio'}</h1>
      {composingDeal && <p className="text-sm text-slate-700">Share a special in a free business update. This is not a paid placement.{page && !page.directory ? ' Publish your free business page first.' : ''}</p> }
      <p className="text-slate-600">Publish your basic business profile for free. No credit card is required. Local customers can follow your updates.</p>
      <Link to="/business/claims" className="bz-text-link">My business claims and directory plan</Link>
      <p className="text-sm text-slate-600">After publishing your free local listing, <Link className="bz-text-link" to="/store-builder">build your online store</Link> and <Link className="bz-text-link" to="/business/products/add">add products</Link> with the same account.</p>
      {error && <p role="alert" className="text-red-700">{error} <button className="underline" onClick={() => { setError(''); setRefresh(value => value + 1); }}>Reload page</button></p>}
      {status && <p role="status" className="font-semibold">{status}</p>}
      {!page && !error && <p role="status">Loading your business page…</p>}
      {page && !page.slug && <p><Link className="underline" to="/business?tab=store-customization">Set your business page name</Link> to get started.</p>}
      {page && !page.directory && !composingDeal && <BusinessGiveawayClaim ready={false}/> }
      {page?.slug && <>
        {page.directory && !composingDeal && <BusinessGiveawayClaim ready={true}/> }
        <section className={panel}>
          <h2 className="text-xl font-bold">{page.directory ? page.name || 'Your business page' : 'Publish your business page'}</h2>
          <form key={JSON.stringify(page.directory)} className="grid gap-3 sm:grid-cols-2" onSubmit={event => void submit(event, 'page')}>
            <label>Business category<input className={field} name="category" list="community-business-categories" required maxLength={60} defaultValue={page.directory?.category} /></label>
            <datalist id="community-business-categories">{directoryCategories.map(category => <option key={category} value={category} />)}</datalist>
            <label>City<input className={field} name="city" required maxLength={80} defaultValue={page.directory?.city || area?.city} /></label>
            <label>State<select className={field} name="state" required defaultValue={page.directory?.state || area?.state || ''}>
              <option value="">Choose a state</option>{followingStates.map(state => <option key={state}>{state}</option>)}
            </select></label>
            <label>ZIP code<input className={field} name="zip" required pattern="[0-9]{5}" inputMode="numeric" maxLength={5} defaultValue={page.directory?.zip || area?.zip} /></label>
            <label>Public phone (optional)<input className={field} name="phone" type="tel" maxLength={24} defaultValue={page.directory?.phone} /></label>
            <label>Public address (optional)<input className={field} name="publicAddress" maxLength={200} defaultValue={page.directory?.publicAddress} /></label>
            <label>Hours or season (optional)<input className={field} name="hours" maxLength={240} defaultValue={page.directory?.hours} /></label>
            <label>Official website or booking link (optional)<input className={field} type="url" name="website" maxLength={2048} defaultValue={page.directory?.website} /></label>
            <label>Service ZIP codes (optional)<input className={field} name="serviceZips" maxLength={1200} defaultValue={page.directory?.serviceZips} placeholder="52501, 52530" /></label>
            <div className="flex items-end"><button type="submit" className="bz-button bz-button-gold" disabled={busy}>{page.directory ? 'Save page details' : 'Publish free business page'}</button></div>
          </form>
          {page.directory && <div className="flex flex-wrap items-center gap-4">
            <Link className="underline" to={'/store/' + page.slug}>View public page</Link>
            <ActivityShareButton path={'/store/' + page.slug} title={page.name} />
          </div>}
        </section>
        {page.directory && <section id="business-post" className={panel + ' scroll-mt-28'}>
          <h2 className="text-xl font-bold">{composingDeal ? 'Your deal' : page.updates.length ? 'Post an update' : 'Add something customers can use'}</h2>
          <p className="text-sm text-slate-600">Share a special, new hours, or what’s happening today. You can post one free update per day.</p>
          <nav className="flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-label="First business post">
            <Link className="underline" to="/business/events">Add an event</Link>
            <Link className="underline" to="/business/menu">Add a menu</Link>
            {import.meta.env.VITE_BEEZIO_SERVICE_BOOKINGS === 'true' && <Link className="underline" to="/business/services">Add a service</Link>}
            <Link className="underline" to="/business/products/add">Add a product</Link>
          </nav>
          <form className="space-y-3" onSubmit={event => void submit(event, 'publish')}>
            <label className="block">{composingDeal ? 'Deal title' : 'Title'}<input className={field} name="title" required maxLength={150} /></label>
            <label className="block">{composingDeal ? 'Offer and how to get it' : 'Details'}<textarea className={field} name="body" required maxLength={2000} rows={4} /></label>
            <button type="submit" className="bz-button bz-button-gold" disabled={busy}>{composingDeal ? 'Publish free deal update' : 'Publish and get a link'}</button>
          </form>
          {latest && !page.updates.some(update => update.id === latest.id) && <ActivityShareButton path={'/business-updates/' + latest.id} title={latest.title} />}
          {page.updates.filter(update => update.status !== 'removed').map(update => <div key={update.id} className="flex flex-wrap items-center gap-3 border-t pt-3">
            {update.status === 'approved' ? <>
              <Link className="underline" to={'/business-updates/' + update.id}>{update.title}</Link>
              <ActivityShareButton path={'/business-updates/' + update.id} title={update.title} />
            </> : <span>{update.title} · Awaiting review</span>}
            <button type="button" className="text-sm underline" disabled={busy} onClick={() => {
              if (window.confirm('Remove this update from Beezio?')) void write('remove', { id: update.id });
            }}>Remove update</button>
          </div>)}
        </section>}
        <nav className="flex flex-wrap gap-4" aria-label="More business tools">
          <Link className="underline" to="/business/listings">Add property or vehicles</Link>
          <Link className="underline" to="/business/audience">Audience and sharing stats</Link>
          <Link className="underline" to="/business">Business Center</Link>
        </nav>
      </>}
    </div>
  </PublicLayout>;
}
