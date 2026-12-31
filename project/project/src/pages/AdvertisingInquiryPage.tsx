import { useEffect,useRef,useState,type FormEvent } from 'react';
import { Link,useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { advertiserInquiryRequest,type InquiryPage } from '../utils/advertisingInquiryClient';
import { inquiryArea,inquiryBudgetLabels,inquiryBudgets,inquiryRadiusMiles,inquiryScopeLabels,inquiryScopes,inquiryStates,inquiryStatusLabels,validateInquiry,type InquiryScope } from '../../shared/advertisingInquiry';

const input='block w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900';
const label='block space-y-1';
export default function AdvertisingInquiryPage(){
  const {user}=useAuth();
  return <AdvertisingInquiryPageBody key={user?.id||"signed-out"}/>;
}
function AdvertisingInquiryPageBody(){
  const {user,hasRole,loading:authLoading}=useAuth();
  const allowed=!!user&&(hasRole('seller')||hasRole('admin'));
  const [params]=useSearchParams();
  const [scope,setScope]=useState<InquiryScope>('town');
  const [page,setPage]=useState(0), [more,setMore]=useState(false), [revision,setRevision]=useState(0);
  const [rows,setRows]=useState<InquiryPage['inquiries']>();
  const [error,setError]=useState(''),[listError,setListError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const retry=useRef<{id:string;fingerprint:string}>();
  const owner=user?.id;
  useEffect(()=>{
    setRows(undefined);setMore(false);setPage(0);setError('');setStatus('');retry.current=undefined;
  },[owner]);
  useEffect(()=>{
    if(!allowed)return;
    const controller=new AbortController();setListError('');setRows(undefined);
    advertiserInquiryRequest<InquiryPage>('mine',{page:String(page)},undefined,controller.signal)
      .then(result=>{if(!controller.signal.aborted){setRows(result.inquiries);setMore(result.more);}})
      .catch(reason=>{if(!controller.signal.aborted)setListError(reason.message);});
    return()=>controller.abort();
  },[allowed,owner,page,revision]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!allowed||busy)return;
    const form=event.currentTarget;
    setError('');setStatus('');
    try{
      const draft=validateInquiry(Object.fromEntries(new FormData(form)));
      const fingerprint=JSON.stringify(draft);
      if(!retry.current||retry.current.fingerprint!==fingerprint)retry.current={id:crypto.randomUUID(),fingerprint};
      setBusy(true);
      await advertiserInquiryRequest('submit',{}, {...draft,id:retry.current.id});
      retry.current=undefined;form.reset();setScope('town');setPage(0);setRevision(x=>x+1);
      setStatus('Your inquiry was received. Track its status below. No charge, reservation, or ad publication was made.');
    }catch(failure){setError((failure as Error).message);}finally{setBusy(false);}
  }
  const today=new Date().toISOString().slice(0,10);
  const fallbackState=(params.get('state')||'').toUpperCase();
  return <main className="mx-auto max-w-3xl space-y-5 bg-white px-4 py-8 text-slate-900 sm:px-6">
    <h1 className="text-3xl font-bold">Advertise with Beezio</h1>
    <p>Tell us about your business and where you want to reach shoppers. Free storefronts remain free. This is an inquiry, not a purchase or a reservation. No payment, advertising package, or audience is promised.</p>
    {authLoading?<p role="status">Checking your account…</p>:!allowed?<section className="space-y-3 rounded-xl border p-4">
      <p>Submit your advertising interests using a verified free business account. Beezio can review your request and you can check its status here.</p>
      {!user?<div className="flex flex-wrap gap-3"><Link className="bz-button bz-button-gold" to="/signup?intent=sell&next=%2Fbusiness%2Fpromotions">Create a free business account</Link><Link className="bz-button bz-button-outline" to="/auth/login?audience=business&next=%2Fbusiness%2Fpromotions">Sign in</Link></div>:<Link className="bz-button bz-button-outline" to="/business">Open your business dashboard</Link>}
      <p>Questions? <a className="bz-text-link" href="mailto:support@beezio.co?subject=Beezio%20advertising%20inquiry">Contact support</a>.</p>
    </section>:<>
      <form onSubmit={submit} className="space-y-4 rounded-xl border p-4 sm:p-6">
        <h2 className="text-xl font-semibold">New advertising inquiry</h2>
        <label className={label}>Business name<input className={input} name="business_name" required minLength={2} maxLength={120}/></label>
        <label className={label}>Business website (optional)<input className={input} name="website" type="url" maxLength={240} placeholder="https://yourbusiness.example"/></label>
        <label className={label}>Reach shoppers in<select className={input} name="scope" value={scope} onChange={event=>setScope(event.target.value as InquiryScope)}>{inquiryScopes.map(s=><option key={s} value={s}>{inquiryScopeLabels[s]}</option>)}</select></label>
        {scope!=='national'&&<label className={label}>State<select className={input} name="state" required defaultValue={inquiryStates.includes(fallbackState)?fallbackState:''}><option value="">Choose state</option>{inquiryStates.map(s=><option key={s}>{s}</option>)}</select></label>}
        {(scope==='town'||scope==='radius')&&<label className={label}>Town or city<input className={input} name="city" required maxLength={80} defaultValue={(params.get('city')||'').slice(0,80)}/></label>}
        {scope==='radius'&&<label className={label}>Radius<select className={input} name="radius_miles">{inquiryRadiusMiles.map(r=><option key={r} value={r}>{r} miles</option>)}</select></label>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Preferred start date<input className={input} name="starts_on" type="date" min={today} required/></label>
          <label className={label}>Preferred last date<input className={input} name="ends_on" type="date" min={today} required/></label>
        </div>
        <label className={label}>Estimated total budget (USD)<select className={input} name="budget">{inquiryBudgets.map(b=><option key={b} value={b}>{inquiryBudgetLabels[b]}</option>)}</select></label>
        <label className={label}>Your promotion or goals (optional)<textarea className={input} name="notes" rows={3} maxLength={1000}/></label>
        <p className="text-sm text-slate-600">Your confirmed account email and request are available privately to Beezio staff for review. This does not start checkout or send an email automatically.</p>
        <button type="submit" disabled={busy} className="bz-button bz-button-gold">{busy?'Submitting…':'Submit inquiry, no charge'}</button>
        {error&&<p role="alert" className="text-red-700">{error}</p>}
        {status&&<p role="status">{status}</p>}
      </form>
      <section className="space-y-3" aria-labelledby="inquiry-history"><h2 id="inquiry-history" className="text-xl font-semibold">My inquiries</h2>
        {listError?<p role="alert" className="text-red-700">{listError} <button type="button" className="underline" onClick={()=>setRevision(x=>x+1)}>Retry</button></p>:!rows?<p role="status">Loading inquiries…</p>:rows.length===0?<p>No inquiries submitted yet.</p>:rows.map(row=><article className="rounded-lg border p-3" key={row.id}>
          <strong>{row.business_name}</strong> · {inquiryStatusLabels[row.status]}
          <p>{inquiryArea(row)} · {row.starts_on} – {row.ends_on}</p><p>Budget: {inquiryBudgetLabels[row.budget]}</p>
        </article>)}
        <div className="flex gap-4">{page>0&&<button className="bz-button bz-button-outline" type="button" onClick={()=>setPage(x=>x-1)}>Previous</button>}{more&&<button className="bz-button bz-button-outline" type="button" onClick={()=>setPage(x=>x+1)}>Next</button>}</div>
      </section>
    </>}
    <p className="text-sm text-slate-600">Manage your free listings in <Link className="bz-text-link" to="/business">your business dashboard</Link>.</p>
  </main>;
}
