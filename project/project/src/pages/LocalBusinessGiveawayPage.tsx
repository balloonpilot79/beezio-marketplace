import ActivityShareButton from '../components/ActivityShareButton';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {Gift} from 'lucide-react';
import PublicLayout from '../components/layout/PublicLayout';
import {useAuth} from '../contexts/AuthContextMultiRole';
import {copyTextToClipboard} from '../utils/clipboard';
import {localGiveawayRequest} from '../utils/localBusinessGiveawayClient';
import {localGiveawayOpen,localGiveawayPath,type LocalGiveaway} from '../../shared/localBusinessGiveaway';

const dollars=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const ends=(value:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'America/Chicago'}).format(Date.parse(value)-1)+' at 11:59 p.m. CT';
type Mine={entered:boolean;winner?:boolean;fulfilled?:boolean};

function HumanCheck({siteKey,onProof}:{siteKey:string;onProof:(proof:string)=>void}) {
 const element=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let widget:string|undefined,active=true;
  let script=document.querySelector<HTMLScriptElement>('script[data-beezio-giveaway-turnstile]');
  const mount=()=>{if(active&&!widget&&element.current&&window.turnstile){
   widget=window.turnstile.render(element.current,{sitekey:siteKey,action:'local_giveaway_entry',callback:onProof,
    'expired-callback':()=>onProof(''),'error-callback':()=>onProof('')});
  }};
  if(window.turnstile)mount();else{
   if(!script){script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.dataset.beezioGiveawayTurnstile='1';script.async=true;document.head.append(script);}
   script.addEventListener('load',mount);
  }
  return()=>{active=false;script?.removeEventListener('load',mount);if(widget)window.turnstile?.remove(widget);};
 },[siteKey,onProof]);
 return <div ref={element} aria-label="Human verification"/>;
}
function Campaign({id}:{id:string}){
 const {user,loading}=useAuth(),[data,setData]=useState<{giveaway:LocalGiveaway;siteKey:string|null}>(),[mine,setMine]=useState<Mine>();
 const [proof,setProof]=useState(''),[reset,setReset]=useState(0),[ack,setAck]=useState(false),[eligible,setEligible]=useState(false),[busy,setBusy]=useState(false);
 const [status,setStatus]=useState(''),[loadError,setLoadError]=useState('');
 useEffect(()=>{
  const c=new AbortController();
  localGiveawayRequest<{giveaway:LocalGiveaway;siteKey:string|null}>({id},undefined,false,c.signal)
   .then(v=>{if(!c.signal.aborted)setData(v);}).catch(e=>{if(!c.signal.aborted)setLoadError(e.message);});
  return()=>c.abort();
 },[id]);
 useEffect(()=>{
  setMine(undefined);
  if(!user||loading)return;
  const c=new AbortController();
  localGiveawayRequest<Mine>({view:'mine',id},undefined,true,c.signal)
   .then(v=>{if(!c.signal.aborted)setMine(v);}).catch(e=>{if(!c.signal.aborted)setStatus(e.message);});
  return()=>c.abort();
 },[id,user,loading]);
 async function enter(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!proof||!data||!ack||!eligible||busy)return;
  setBusy(true);setStatus('');
  try{
   await localGiveawayRequest({}, {id,action:'enter',proof,eligible,accepted:ack,rules:data.giveaway.campaign.rules},true);
   setMine({entered:true});setStatus('Your free entry is recorded.');
  }catch(e){setStatus(e instanceof Error?e.message:'Entry not confirmed. Try again.');setProof('');setReset(x=>x+1);}
  finally{setBusy(false);}
 }
 if(!data)return <p role={loadError?'alert':'status'}>{loadError||'Loading local giveaway…'}</p>;
 const g=data.giveaway,open=localGiveawayOpen(g.campaign);
 const login='/auth/login?'+new URLSearchParams({audience:'buyer',next:localGiveawayPath(id)});
 const signup='/account/signup?'+new URLSearchParams({next:localGiveawayPath(id)});
 return <article className="space-y-4 rounded-2xl border bg-white p-5">
  {g.artwork&&<img className="mx-auto max-h-80 w-full rounded-xl bg-slate-50 object-contain" src={g.artwork} alt={g.business_name+' giveaway artwork'}/>}
  <p className="font-semibold text-amber-900">{g.city}, {g.state} · Local business giveaway</p>
  <h1 className="text-3xl font-bold">Win a {dollars(g.prize_cents)} {g.business_name} gift card</h1>
  <p><Link to={'/store/'+encodeURIComponent(g.store_slug)} className="underline">{g.business_name}</Link> supplies the prize. No purchase, sharing or following required.</p>
  <ActivityShareButton path={'/store/'+encodeURIComponent(g.store_slug)} title={g.business_name} compact />
  <p>{open?'Enter through '+ends(g.campaign.ends_at)+'.':'Entries are closed.'} One free entry per eligible participant.</p>
  <details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Official rules</summary><p className="mt-2 whitespace-pre-wrap break-words">{g.campaign.rules}</p></details>
  {mine?.winner ? <p className="rounded-lg bg-amber-100 p-3 font-semibold">{mine.fulfilled?'Your prize has been marked fulfilled.':'You were selected, subject to eligibility verification. See the official rules for prize instructions.'}</p> :
   mine?.entered ? <p className="font-semibold">Your free entry is recorded.</p> : open&&(!loading&&(!user?<div className="flex flex-wrap gap-3"><Link to={login} className="bz-button bz-button-gold">Sign in to enter free</Link><Link to={signup} className="bz-button">Create a free account</Link></div>:
    data.siteKey?<form className="space-y-3" onSubmit={e=>void enter(e)}>
      <label className="flex gap-2"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)} required/> I’ve read and accept the official rules.</label>
      <label className="flex gap-2"><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)} required/> I meet the official eligibility requirements.</label>
      {ack&&eligible&&<HumanCheck key={reset} siteKey={data.siteKey} onProof={setProof}/>}
      <button className="bz-button bz-button-gold" type="submit" disabled={!ack||!eligible||!proof||busy}>Enter free</button>
    </form>:<p>Entry verification is temporarily unavailable.</p>))}
  <button type="button" className="bz-button" onClick={async()=>{
   const url=window.location.origin+localGiveawayPath(id);
   try{
    if(navigator.share){await navigator.share({title:g.business_name+' giveaway',url});return;}
    setStatus(await copyTextToClipboard(url)?'Giveaway link copied.':'Could not copy the link.');
   }catch(e){if(!(e instanceof Error)||e.name!=='AbortError')setStatus('Could not open sharing. Copy the address to share.');}
  }}>Share this giveaway (optional)</button>
  <p role="status">{status}</p>
 </article>;
}
type Card=Omit<LocalGiveaway,'campaign'> & {ends_at:string};
function Directory(){
 const [params,setParams]=useSearchParams(),city=params.get('city')||'',page=params.get('page')||'1';
 const [data,setData]=useState<{giveaways:Card[];more:boolean}>(),[error,setError]=useState('');
 useEffect(()=>{
  const c=new AbortController();setData(undefined);setError('');
  localGiveawayRequest<{giveaways:Card[];more:boolean}>({city,page},undefined,false,c.signal)
    .then(v=>{if(!c.signal.aborted)setData(v);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});
  return()=>c.abort();
 },[city,page]);
 return <>
  <h1 className="flex gap-2 text-3xl font-bold"><Gift aria-hidden="true"/> Local business giveaways</h1>
  <p>Free giveaways from businesses in Beezio towns. Each business provides its own prize.</p>
  <form key={city} className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();setParams({city:String(new FormData(e.currentTarget).get('city')||'').trim()});}}>
   <label>Find your town<input className="block rounded-lg border p-2" name="city" maxLength={80} defaultValue={city} placeholder="City name"/></label>
   <button className="bz-button bz-button-gold">Find giveaways</button>
  </form>
  {error?<p role="alert">{error}</p>:!data?<p role="status">Loading local giveaways…</p>:!data.giveaways.length?<p>No open local giveaways{city?' in '+city:''} right now.</p>:
  <div className="grid gap-4 sm:grid-cols-2">{data.giveaways.map(g=><article key={g.id} className="overflow-hidden rounded-xl border bg-white"><Link className="block" to={localGiveawayPath(g.id)}>
   {g.artwork&&<img className="h-44 w-full bg-slate-50 object-contain" src={g.artwork} loading="lazy" alt={g.business_name+' giveaway artwork'}/>}
   <div className="p-4"><h2 className="text-xl font-bold">{g.business_name}</h2><p>{g.city}, {g.state} · {dollars(g.prize_cents)} gift card</p><p>Ends {ends(g.ends_at)}</p></div>
  </Link><div className="px-4 pb-3"><ActivityShareButton path={'/store/'+encodeURIComponent(g.store_slug)} title={g.business_name} compact /></div></article>)}</div>}
  {data&&<div className="flex gap-4">{Number(page)>1&&<button className="bz-button" onClick={()=>setParams({city,page:String(Number(page)-1)})}>Previous</button>}
   {data.more&&<button className="bz-button" onClick={()=>setParams({city,page:String(Number(page)+1)})}>Next</button>}</div>}
 </>;
}
export default function LocalBusinessGiveawayPage(){
 const {id}=useParams();
 return <PublicLayout contentClassName="max-w-3xl"><main className="space-y-4">
  <Link to={id?'/giveaways/local':'/giveaways'} className="underline">{id?'All local giveaways':'Beezio giveaways'}</Link>
  {id?<Campaign key={id} id={id}/>:<Directory/>}
  <Link to="/signup?intent=community" className="bz-button">Set up your free Beezio business page</Link>
 </main></PublicLayout>;
}
