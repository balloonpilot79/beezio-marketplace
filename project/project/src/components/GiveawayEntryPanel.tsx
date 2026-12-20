import {useEffect,useRef,useState} from 'react';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import {Gift} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {copyTextToClipboard} from '../utils/clipboard';
import {giveawayEntryHref,hasGiveawayHint,recordGiveawayEntry,requestGiveaway,type GiveawayData,type GiveawayHint} from '../utils/giveawayEntry';
import './giveawayDiscovery.css';
declare global {interface Window {turnstile?:{render:(el:HTMLElement,options:Record<string,unknown>)=>string;reset:(id:string)=>void;remove:(id:string)=>void}}}

const fmt=(s:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeStyle:'short',timeZone:'America/Chicago'}).format(new Date(s));

/** Explicit entry only. Merely opening, copying, or posting an ordinary share is never a ticket. */
export default function GiveawayEntryPanel({hint={},initialData,signInNext,placement}:{hint?:GiveawayHint;initialData?:GiveawayData;signInNext?:string;placement?:'business-share'}){
 const sharePanel=placement==='business-share';
 const hintKey=new URLSearchParams(hint).toString();
 const [data,setData]=useState<GiveawayData|null>(initialData||null),[status,setStatus]=useState(''),[auth,setAuth]=useState<'checking'|'guest'|'verified'|'unverified'>('checking');
 const [accepted,setAccepted]=useState(false),[count,setCount]=useState<number|null>(null),[name,setName]=useState(''),[eligible,setEligible]=useState(false),[consent,setConsent]=useState(false),[proof,setProof]=useState(''),[busy,setBusy]=useState(false);
 const [entryConfirmed,setEntryConfirmed]=useState(false);
 const challenge=useRef<HTMLDivElement>(null),widget=useRef<string|null>(null),running=useRef(false);
 const entryHref=signInNext||giveawayEntryHref(hint);
 const login='/auth/login?'+new URLSearchParams({audience:'buyer',next:entryHref});
 useEffect(()=>{let active=true;
  (async()=>{try{
   const {data:session}=await supabase.auth.getSession();
   const token=session.session?.access_token;
   const response=initialData||await requestGiveaway(undefined,token,hint);if(!active)return;setData(response);
   if(!token){setAuth('guest');return;}
   try{const mine=await requestGiveaway({action:'mine'},token);if(!active)return;setAccepted(mine.accepted===true);setCount(mine.count);setAuth('verified');}
   catch(e){if(!active)return;setAuth('unverified');setStatus((e as Error).message);}
  }catch(e){if(active){setStatus((e as Error).message);setAuth('unverified');}}})();
  return()=>{active=false};
 },[hintKey,initialData]);
 const ready=auth==='verified'&&accepted&&data?.open===true;
 useEffect(()=>{
  if(!ready||!data?.siteKey||!challenge.current)return;
  let gone=false;
  const mount=()=>{if(gone||widget.current||!challenge.current||!window.turnstile)return;widget.current=window.turnstile.render(challenge.current,{sitekey:data.siteKey,action:'giveaway_entry',callback:(v:string)=>{if(!gone)setProof(v)},'expired-callback':()=>setProof(''),'error-callback':()=>setProof('')});};
  let script:HTMLScriptElement|null=null;
  if(window.turnstile)mount();else{
   script=document.querySelector('script[data-beezio-giveaway-turnstile]');
   if(!script){script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.dataset.beezioGiveawayTurnstile='1';document.head.append(script);}
   script.addEventListener('load',mount);
  }
  return()=>{gone=true;script?.removeEventListener('load',mount);if(widget.current)window.turnstile?.remove(widget.current);widget.current=null;setProof('')};
 },[ready,data?.siteKey]);
 const getToken=async()=>{const {data:session}=await supabase.auth.getSession();const token=session.session?.access_token;if(!token)throw Error('Sign in with a verified Beezio account first');return token;};
 const refresh=async(token:string)=>{const mine=await requestGiveaway({action:'mine'},token);setCount(mine.count);setAccepted(mine.accepted===true);};
 const accept=async()=>{if(running.current||!name.trim()||!eligible||!consent||!data?.campaign.rules)return;running.current=true;setBusy(true);setStatus('');
  try{const token=await getToken();await requestGiveaway({action:'accept',name,eligible:true,acceptRules:true,rules:data.campaign.rules},token);await refresh(token);setStatus('Rules accepted. Choose either free entry method.');}catch(e){setStatus((e as Error).message)}finally{running.current=false;setBusy(false)}
 };
 const enter=async(source:'share'|'free_entry')=>{if(running.current||!ready||!proof||source==='share'&&!data?.selected)return;
  running.current=true;setBusy(true);setStatus('');let copied=false;
  try{
   // Trigger clipboard directly from this intentional user gesture. No app or post is opened.
   if(source==='share'){copied=await copyTextToClipboard(data!.selected!.url);if(!copied){setStatus('Could not copy the Beezio link. No ticket recorded. You can still enter free without sharing.');return;}}
   const token=await getToken();
   await recordGiveawayEntry({source,target:data?.selected,challenge:proof,token,hint,eventId:crypto.randomUUID()});
   setEntryConfirmed(true);
   trackVisitorAction('giveaway_entry_confirmed',{action_kind:source});
   setStatus(copied?'Beezio link copied. One ticket recorded!':'One free ticket recorded!');
   await refresh(token).catch(()=>{});
  }catch(e){setStatus((copied?'Link copied. ':'')+'No new ticket confirmed. '+(e as Error).message);}
  finally{setProof('');if(widget.current)window.turnstile?.reset(widget.current);running.current=false;setBusy(false)}
 };
 return <section className="giveaway-inline-entry" aria-label="Beezio giveaway entry">
  <div className="giveaway-inline-title"><Gift size={20} aria-hidden="true"/><strong>Enter on Beezio</strong></div>
  <p>{sharePanel?'One $25 gift card, one nationwide winner. Verify your entry and copy this Beezio business link for one ticket. No social post is required.':'One $25 gift card, one nationwide winner. Both free entry methods have the same verification, limits and chances. Posting, tagging or following anywhere never earns an extra ticket.'}</p>
  {!data&&<p role="status">{status||'Checking giveaway…'}</p>}
  {data&&<>
   {!data.open?<p>Entries are not open.</p>:<p>Open through {fmt(data.campaign.ends_at)} CT.</p>}
   {data.campaign.rules&&<details open={auth==='verified'&&!accepted||undefined}><summary>Official rules</summary><p className="giveaway-rules-copy">{data.campaign.rules}</p></details>}
   {data.selected&&<p><strong>{data.selected.title}</strong> · <a href={data.selected.url}>View listing</a></p>}
   {hasGiveawayHint(hint)&&!data.selected&&<p>This share listing cannot be verified right now. Free entry without sharing is still available.</p>}
   {data.open&&<>
    {auth==='checking'&&<p>Checking your account…</p>}
    {(auth==='guest'||auth==='unverified')&&<p><a className="town-giveaway-button" href={login}>Sign in with verified email to enter</a></p>}
    {auth==='verified'&&!accepted&&<div className="giveaway-accept-controls">
     <label>Name <input value={name} maxLength={80} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>
     <label><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/> I meet the official eligibility requirements.</label>
     <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I accept the current official rules.</label>
     <button type="button" className="town-giveaway-button" disabled={busy||!name.trim()||!eligible||!consent} onClick={()=>void accept()}>Accept rules once</button>
    </div>}
    {auth==='verified'&&accepted&&<>
     <p>Eligibility already verified. Complete the human check and choose one action. Wait at least 10 seconds between tickets.</p>
     <div ref={challenge} aria-label="Human verification"/>
     <div className="giveaway-inline-options">
      {data.selected&&<button type="button" className="town-giveaway-button" disabled={busy||!proof} onClick={()=>void enter('share')}>Copy Beezio link &amp; enter</button>}
      {!sharePanel&&<button type="button" className="town-giveaway-button" disabled={busy||!proof} onClick={()=>void enter('free_entry')}>Enter free without sharing</button>}
     </div>
     {!sharePanel&&<p>No need to send or publish the copied link. Both actions give one ticket.</p>}
    </>}
    {sharePanel&&<p><a href={giveawayEntryHref()}>Terms and Conditions</a></p>}
   {count!==null&&<p><strong>Your tickets: {count}</strong></p>}
   </>}
   <p role="status" className="giveaway-entry-status">{status}</p>
   {auth==='verified'&&accepted&&(entryConfirmed||(count!==null&&count>0))&&<div className="giveaway-accept-controls" aria-label="Giveaway entry confirmed">
    <p><strong>Congratulations! You're entered.</strong> If you win, we'll notify you by email.</p>
    <p>Know a great restaurant or small business in your town? Help your neighbors discover it on Beezio.</p>
    <p><a className="town-giveaway-button" href="/contact?topic=local-business">Suggest a local business</a></p>
    <p>Optional — your entry is already recorded. Suggestions do not earn tickets or affect your chances.</p>
   </div>}
  </>}
 </section>;
}
