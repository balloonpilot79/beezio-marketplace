import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';
import ImageUploader from '../components/ImageUploader';

type Partner={id:string;name:string;city:string;state:string;status:string;code?:string;website:string;contact_email?:string};
type Member={business_id:string;claim_id:string;city:string;state:string;status:string;business?:{listing?:{name?:string}};partner?:{name?:string}};
type Claim={id:string;business?:{listing?:{name?:string;city?:string;state?:string}}};
type Redemption={business_id:string;placement:string;promotion_id:string;starts_at:string;ends_at:string;benefit_month:string};
type Queue={partners:Partner[];members:Member[]};
type Account=Queue & {claims:Claim[];redemptions:Redemption[];benefitMonth:string;isAdmin:boolean};

const panel='space-y-3 rounded-xl border border-slate-200 bg-white p-4';
const field='block w-full rounded border border-slate-300 bg-white p-2';
const button='rounded bg-amber-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50';
const enabled=import.meta.env.VITE_BEEZIO_CHAMBER_PARTNERSHIPS==='true';
function values(event:FormEvent<HTMLFormElement>){event.preventDefault();return Object.fromEntries(new FormData(event.currentTarget));}
async function request<T>(operation:string,body?:object):Promise<T>{
 const {data:{session}}=await supabase.auth.getSession();
 if(!session?.access_token) throw new Error('Sign in to continue.');
 const r=await fetch('/.netlify/functions/chamber-partnerships?action='+operation,{
  method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined
 });
 const result=await r.json().catch(()=>null);
 if(!r.ok||!result) throw new Error(result?.error||'Chamber service is unavailable.');
 return result;
}

function ReviewCard({id,kind,title,detail,status,actions,busy,submit}:{id:string;kind:'partner'|'member';title:string;detail:string;status:string;actions:string[];busy:boolean;submit:(op:string,body:object)=>Promise<void>}){
 return <form className={panel} onSubmit={e=>{const v=values(e);void submit('review-'+kind,{id,action:v.action,note:v.note});}}>
  <h3 className="font-semibold">{title}</h3><p className="text-sm">{detail} · {status}</p>
  {!!actions.length&&<><label className="block">Decision<select name="action" className={field}>{actions.map(a=><option key={a} value={a}>{a}</option>)}</select></label>
  <label className="block">Independent verification / decision note<textarea name="note" className={field} required minLength={12} maxLength={1500}/></label>
  <button className={button} disabled={busy}>Save review</button></>}
 </form>;
}

export default function ChamberPartnershipPage(){
 const {user}=useAuth();
 const [account,setAccount]=useState<Account|null>(null),[queue,setQueue]=useState<Queue|null>(null),[offset,setOffset]=useState(0);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState(''),[photos,setPhotos]=useState<Record<string,string>>({});
 const [showReview,setShowReview]=useState(false);
 useEffect(()=>{
  setAccount(null);setQueue(null);setShowReview(false);setPhotos({});setStatus('');setError('');
  if(!enabled||!user?.id)return;let stale=false;
  request<Account>('mine').then(a=>{if(!stale)setAccount(a)}).catch(e=>{if(!stale)setError(e.message)});
  return()=>{stale=true};
 },[user?.id]);
 async function refreshReview(next=offset){
  const q=await request<Queue>('review&offset='+next);setQueue(q);setOffset(next);setShowReview(true);
 }
 async function submit(op:string,body:object){
  if(busy)return;setBusy(true);setStatus('');setError('');
  try{await request(op,body);setStatus(op==='redeem'?'Your monthly promotion was scheduled. No charge.':'Request saved.');
   setAccount(await request<Account>('mine'));
   if(showReview)await refreshReview();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const emailPath=encodeURIComponent('/chamber-partnerships');
 if(!enabled)return <main className="mx-auto max-w-3xl p-5"><h1 className="text-2xl font-bold">Chamber partnerships</h1><p>Applications are not open yet.</p><Link to="/" className="underline">Back to Beezio</Link></main>;
 return <main className="mx-auto max-w-3xl space-y-5 p-5 text-slate-900">
  <header className="rounded-xl bg-slate-900 p-6 text-white"><h1 className="text-3xl font-bold">Your community's online Main Street</h1>
  <p className="mt-3">Beezio helps chambers bring business back to Main Street. Members can reach neighbors and sell nationwide while keeping their own name, prices, website and existing payment systems. Beezio handles checkout only for purchases made on Beezio. Partner at no cost to your chamber.</p></header>
  <section className={panel}><h2 className="text-xl font-bold">Your chamber can sell, too</h2><p>Open a free branded storefront for eligible chamber merchandise and products. Keep your prices and fulfillment choices; existing Beezio checkout fees apply on completed sales. No need to switch payment providers or move membership dues.</p><Link className="underline font-semibold" to="/signup?intent=sell">Open your free storefront</Link><p>Existing buyer referrals and seller-approved affiliates can earn on qualifying completed sales. No earnings, sales or traffic are guaranteed.</p></section>
  <section className={panel}><h2 className="text-xl font-bold">Monthly benefits for verified members</h2>
  <ul className="list-disc pl-5"><li>Each month: three days in Daily Deals and seven days as a Featured Business in your verified home town.</li><li>No subscription or automatic charge for these member placements.</li><li>Free basic business listing and storefront remain available without a chamber.</li></ul>
  <p className="text-sm">Redeem each benefit once per calendar month (Central time) while membership is verified. Unused benefits do not roll over. Placements may finish in the next month, and must end before you redeem the same benefit again. Other-town and optional paid advertising are separate.</p></section>
  {!user?<section className={panel}><h2 className="font-bold">Apply or join</h2><Link className={button} to={'/auth/login?next='+emailPath}>Sign in to continue</Link><p><Link className="underline" to="/signup">Create a free Beezio account</Link></p></section>:<>
   {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
   {status&&<p role="status" className="rounded bg-green-50 p-3">{status}</p>}
   {!account&&!error&&<p>Loading your chamber information…</p>}
   {account&&<>
   <form className={panel} onSubmit={e=>{const f=values(e);void submit('apply',{...f,authorized:f.authorized==='on'});}}>
    <h2 className="text-xl font-bold">Represent a chamber?</h2><p>Apply for the free partnership. Beezio reviews your official chamber details before issuing a unique invitation code.</p>
    <label className="block">Chamber name<input className={field} name="name" minLength={3} maxLength={160} required/></label>
    <label className="block">City<input className={field} name="city" maxLength={160} required/></label>
    <label className="block">State (two-letter code)<input className={field} name="state" minLength={2} maxLength={2} required/></label>
    <label className="block">Official HTTPS website<input className={field} name="website" type="url" maxLength={500} required/></label>
    <label className="flex gap-2"><input type="checkbox" name="authorized" required/>I am authorized to represent this chamber.</label>
    <button className={button} disabled={busy}>Submit partnership application</button>
   </form>
   {account.partners.map(p=><section key={p.id} className={panel}><h3 className="font-semibold">{p.name} · {p.status}</h3><p>{p.city}, {p.state}</p>
    {p.status==='active'&&p.code&&<><label className="block">Member invitation code<input readOnly className={field} value={p.code}/></label><p className="text-sm">Share with members. Membership is reviewed independently; the code alone does not grant benefits.</p></>}</section>)}
   <form className={panel} onSubmit={e=>void submit('join',values(e))}>
    <h2 className="text-xl font-bold">Join as a chamber member</h2><p>First claim your existing business listing. After its ownership is approved, use the chamber's code to request membership verification.</p>
    {account.claims.length?<><label className="block">Approved business<select name="claim" className={field} required><option value="">Choose business</option>{account.claims.map(c=><option key={c.id} value={c.id}>{c.business?.listing?.name||'Approved listing'} · {c.business?.listing?.city}, {c.business?.listing?.state}</option>)}</select></label>
     <label className="block">Chamber invitation code<input name="code" className={field} required maxLength={35}/></label><button className={button} disabled={busy}>Request member verification</button></>:<Link className="underline" to="/business/claims">View or start a business claim</Link>}
   </form>
   {account.members.map(m=>{const used=account.redemptions.filter(r=>r.business_id===m.business_id&&(r.benefit_month===account.benefitMonth||Date.parse(r.ends_at)>Date.now()));const available=['daily_deal','featured'].filter(p=>!used.some(r=>r.placement===p));
    return <section key={m.business_id} className={panel}><h3 className="font-bold">{m.city}, {m.state} · {m.status}</h3>
     {used.map(r=><p key={r.promotion_id}>{r.placement==='daily_deal'?'Daily Deal':'Featured Business'}: monthly benefit · {r.benefit_month.slice(0,7)}; ends {new Date(r.ends_at).toLocaleString()}.</p>)}
     {m.status==='verified'&&available.length>0&&<form className="space-y-3" onSubmit={e=>void submit('redeem',{...values(e),business:m.business_id,benefitMonth:account.benefitMonth,image:photos[m.business_id]||''})}>
       <label className="block">Monthly placement<select name="placement" className={field}>{available.map(p=><option key={p} value={p}>{p==='daily_deal'?'Daily Deal · 3 days':'Featured Business · 7 days'}</option>)}</select></label>
       <label className="block">Title<input name="title" className={field} required maxLength={150}/></label>
       <label className="block">Description<textarea name="description" className={field} required maxLength={1000}/></label>
       <ImageUploader label="Real business or offer photo" currentImageUrl={photos[m.business_id]||''} onImageUpload={url=>setPhotos(old=>({...old,[m.business_id]:url}))} folderPath={user.id+'/promotions'} aspectRatio="banner"/>
       <p className="text-sm">Starts immediately in your approved home town. $0, no payment.</p><button className={button} disabled={busy||!photos[m.business_id]}>Publish monthly placement</button>
     </form>}</section>})}
   {account.isAdmin&&<section className={panel}><h2 className="text-xl font-bold">Chamber administration</h2><button className={button} disabled={busy} onClick={()=>{void refreshReview(0).catch(e=>setError(e.message));}}>Load review queue</button>
    {queue&&<><div className="flex gap-2"><button className={button} disabled={!offset||busy} onClick={()=>void refreshReview(Math.max(0,offset-50)).catch(e=>setError(e.message))}>Previous</button><button className={button} disabled={busy||(queue.partners.length<50&&queue.members.length<50)} onClick={()=>void refreshReview(offset+50).catch(e=>setError(e.message))}>Next</button></div>
     {queue.partners.map(p=><ReviewCard key={p.id} id={p.id} kind="partner" title={p.name} detail={p.city+', '+p.state+' · '+p.website+' · '+(p.contact_email||'')} status={p.status} actions={p.status==='pending'?['activate','reject']:p.status==='active'?['pause','rotate']:p.status==='paused'?['activate']:[]} busy={busy} submit={submit}/>)}
     {queue.members.map(m=><ReviewCard key={m.business_id} id={m.business_id} kind="member" title={m.business?.listing?.name||'Business membership'} detail={m.city+', '+m.state+' · '+(m.partner?.name||'Chamber')} status={m.status} actions={m.status==='pending'?['verify','reject']:m.status==='verified'?['revoke']:m.status==='revoked'||m.status==='rejected'?['verify']:[]} busy={busy} submit={submit}/>)}
    </>}</section>}
   </>}
  </>}
 </main>;
}
