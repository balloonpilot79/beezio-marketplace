import BusinessGiveawayCampaignReview from './BusinessGiveawayCampaignReview';
import {localGiveawayPath} from '../../shared/localBusinessGiveaway';
import { useEffect, useState, type FormEvent } from 'react';
import { businessGiveawayClaimOpen, businessGiveawayMaxImage } from '../../shared/businessGiveawayClaim';
import { supabase } from '../lib/supabase';

type Claim = {id:string;business_name:string;store_slug:string;city:string;state:string;prize_cents:number;requested_end:string;claimed_at:string;artwork?:string|null};
type Status = {claim:Claim|null;open:boolean;live?:boolean};
const field = 'block min-h-11 w-full rounded-lg border border-slate-400 bg-white p-2 text-slate-900';
const money = (cents:number) => (cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});

async function request<T>(query = '', body?: unknown, signal?: AbortSignal): Promise<T> {
  const {data} = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again to continue.');
  const res = await fetch('/.netlify/functions/business-giveaway-claim'+query,{
    method:body ? 'POST':'GET',signal,
    headers:{Authorization:'Bearer '+data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,
  });
  const value = await res.json().catch(()=>null);
  if (!res.ok || !value) throw new Error(value?.error || 'Could not load the giveaway. Try again.');
  return value;
}

export function BusinessGiveawayClaim({ready}:{ready:boolean}) {
  const [state,setState] = useState<Status>();
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [submitted,setSubmitted] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!ready) return;
    const controller = new AbortController();
    request<Status>('',undefined,controller.signal).then(result=>{
      if (!controller.signal.aborted) setState(result);
    }).catch(err=>{if (!controller.signal.aborted) setError(err.message);});
    return ()=>controller.abort();
  },[ready,retry]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const art = values.get('artwork');
    setError('');
    if (!(art instanceof File) || !art.size || art.size > businessGiveawayMaxImage) {
      setError('Choose a JPG, PNG or WebP image up to 1 MB.'); return;
    }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await art.arrayBuffer());
      let binary = '';
      for (let index=0;index<bytes.length;index+=8192) binary+=String.fromCharCode(...bytes.subarray(index,index+8192));
      await request('',{amount:values.get('amount'),endDate:values.get('endDate'),
        artwork:btoa(binary),confirmsArtwork:values.get('confirmsArtwork')==='on'});
      setSubmitted(true);
    } catch (reason) { setError(reason instanceof Error?reason.message:'The spot could not be claimed.'); }
    finally { setBusy(false); }
  }

  const open = state?.open ?? businessGiveawayClaimOpen();
  return <section id="business-giveaway" className="scroll-mt-28 space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-5">
    <h2 className="text-xl font-bold">Run a free local giveaway</h2>
    <p>Open to every business in every Beezio town. Supply a gift card of $25 or more and Beezio waives the advertising fee. No subscription or card payment required.</p>
    <p><strong>Claim by January 31, 2027 (Central time).</strong> Your giveaway can end later.</p>
    {(submitted || state?.claim) ? <p role="status" className="font-semibold">
      {state?.live ? 'Your giveaway has been published.' : 'Your free spot is reserved. Your giveaway is awaiting Beezio review and isn’t public yet.'}
      {state?.claim && ' '+money(state.claim.prize_cents)+' gift card · Requested end: '+state.claim.requested_end+'.'}
    </p> : !open ? <p>Free claims are closed.</p> : !ready ? <p>Publish your free business page first. Then come back here to claim your spot.</p> : state ? <form onSubmit={event=>void submit(event)} className="grid gap-3">
      <label className="font-semibold">Gift card amount ($)<input className={field} name="amount" type="number" min="25" max="9999.99" step="0.01" defaultValue="25" required /></label>
      <label className="font-semibold">When should the giveaway end?<input className={field} name="endDate" type="date" required /></label>
      <label className="font-semibold">Gift card picture<input className={field} name="artwork" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
      <p className="text-sm">JPG, PNG or WebP, up to 1 MB. Upload a promotional image only. Never upload the gift card number, PIN, barcode or QR code.</p>
      <label className="flex items-start gap-2"><input type="checkbox" name="confirmsArtwork" required className="mt-1" /> My image has no redeemable codes, and my business will provide the prize to the winner.</label>
      <button type="submit" disabled={busy} className="bz-button bz-button-gold min-h-11 justify-self-start">{busy?'Reserving your spot…':'Claim free giveaway spot'}</button>
    </form> : !error ? <p role="status">Checking your giveaway spot…</p> : null}
    {state?.live && state.claim && <a className="bz-button bz-button-gold" href={localGiveawayPath(state.claim.id)}>View and share your giveaway</a>}
    {error && <p role="alert" className="font-semibold text-red-800">{error}{!state && <> <button type="button" className="underline" onClick={()=>{setError('');setRetry(i=>i+1);}}>Try again</button></>}</p>}
  </section>;
}

export function BusinessGiveawayReview() {
  const [page,setPage] = useState(0);
  const [result,setResult] = useState<{claims:Claim[];more:boolean}>();
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!page) return;
    const controller = new AbortController();
    request<{claims:Claim[];more:boolean}>('?view=review&page='+page,undefined,controller.signal).then(value=>{
      if (!controller.signal.aborted) setResult(value);
    }).catch(err=>{if (!controller.signal.aborted) setError(err.message);});
    return ()=>controller.abort();
  },[page,retry]);
  function go(next:number) {setResult(undefined);setError('');setPage(next);}
  return <section className="space-y-3 rounded-xl border p-4">
    <h2 className="text-lg font-bold">Local business giveaway requests</h2>
    <p>Review and publish merchant giveaways individually. These requests are separate from the national drawing.</p>
    <button className="bz-button" onClick={()=>page ? setRetry(i=>i+1) : go(1)}>{page?'Refresh giveaway requests':'Load giveaway requests'}</button>
    {state?.live && state.claim && <a className="bz-button bz-button-gold" href={localGiveawayPath(state.claim.id)}>View and share your giveaway</a>}
    {error && <p role="alert">{error}</p>}
    {page>0 && !result && !error && <p role="status">Loading requests…</p>}
    {result?.claims.length===0 && <p>No requests on this page.</p>}
    {result?.claims.map(claim=><article key={claim.id} className="space-y-1 border-t pt-3">
      <a className="font-semibold underline" href={'/store/'+encodeURIComponent(claim.store_slug)}>{claim.business_name}</a>
      <p>{claim.city}, {claim.state} · {money(claim.prize_cents)} · Requested end: {claim.requested_end}</p>
      {claim.artwork ? <img src={claim.artwork} alt="Submitted promotional gift card artwork" loading="lazy" className="max-h-36 max-w-full" /> : <p>Artwork unavailable. Try refreshing.</p>}
      <BusinessGiveawayCampaignReview id={claim.id}/>
    </article>)}
    {result && <div className="flex gap-3">
      {page>1 && <button className="bz-button" onClick={()=>go(page-1)}>Previous page</button>}
      {result.more && <button className="bz-button" onClick={()=>go(page+1)}>Next page</button>}
    </div>}
  </section>;
}
