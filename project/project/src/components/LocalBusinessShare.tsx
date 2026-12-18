import {useEffect,useRef,useState} from 'react';
import {Gift} from 'lucide-react';
import {nextBusinessShareCaption,businessShareStorage} from '../utils/giveawayShareCaption';
import {copyTextToClipboard} from '../utils/clipboard';
import {supabase} from '../lib/supabase';
import './giveawayDiscovery.css';

export type LocalBusinessShareTarget={title:string;url:string;market:string;store?:string;listing?:string;category?:string;page?:string;photo?:string;event?:string;details?:string;photoCredit?:string;photoCreditLinks?:{href:string;label:string}[]};
type Completion='native_share'|'copy_link';
const entryLink=(target:LocalBusinessShareTarget)=>'/giveaways?'+new URLSearchParams({market:target.market})+'#giveaway-entry';
export async function recordLocalShare(target:LocalBusinessShareTarget,completion:Completion){
 try{
  const {data}=await supabase.auth.getSession();if(!data.session)return;
  const {market,store,listing,category,page,event}=target;
  await fetch('/.netlify/functions/discover-giveaway',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({action:'track_share',eventId:crypto.randomUUID(),completion,targetHint:{market,store,listing,category,page,event}}),keepalive:true});
 }catch{/* Analytics never prevents normal sharing. */}
}
export function useLocalBusinessShare(){
 const [draft,setDraft]=useState<{target:LocalBusinessShareTarget;caption:string}|null>(null),[done,setDone]=useState(false),[status,setStatus]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(draft&&!dialog.current?.open)dialog.current?.showModal()},[draft]);
 const close=()=>{dialog.current?.close();setDraft(null)};
 const native=async(t:LocalBusinessShareTarget,caption:string)=>{
  if(typeof navigator.share!=='function')return false;
  try{await navigator.share({title:t.title,text:caption,url:t.url});void recordLocalShare(t,'native_share');setDone(true);setStatus('Share sent to your chosen app.');return true}
  catch(e){if(e&&typeof e==='object'&&'name' in e&&e.name==='AbortError')return true;return false}
 };
 const open=async(target:LocalBusinessShareTarget)=>{
  setDone(false);setStatus('');const caption=(target.event&&target.details?target.details+'\n\n':'')+nextBusinessShareCaption(target.title,businessShareStorage());
  if(await native(target,caption))return;
  setDraft({target,caption});
 };
 const panel=draft&&<dialog ref={dialog} className="local-business-share-dialog" aria-label={draft.target.event?"Share local event":"Share local business"} onClose={()=>setDraft(null)}>
  <div className="local-business-share-head"><strong>{draft.target.event?"Share this event":"Share this business"}</strong><button type="button" onClick={close} aria-label="Close share preview">×</button></div>
  {draft.target.photo&&<img className="local-business-share-image" src={draft.target.photo} alt="" onError={e=>{e.currentTarget.hidden=true}}/>}
  <h2>{draft.target.title}</h2>{draft.target.photoCredit&&<small>{draft.target.photoCredit} {draft.target.photoCreditLinks?.map(link=><a key={link.href} href={link.href} target="_blank" rel="noreferrer">{link.label} </a>)}</small>}{draft.target.details&&<p>{draft.target.details}</p>}<p className="local-business-share-url">{draft.target.url}</p>
  <p className="local-business-share-caption">{draft.caption}</p>
  <div className="local-business-share-actions">
   {typeof navigator!=='undefined'&&typeof navigator.share==='function'&&<button className="town-giveaway-button" type="button" onClick={()=>void native(draft.target,draft.caption)}>Share…</button>}
   <button className="town-giveaway-button" type="button" onClick={async()=>{if(await copyTextToClipboard(draft.caption+'\n'+draft.target.url)){void recordLocalShare(draft.target,'copy_link');setDone(true);setStatus('Caption and link copied.')}else setStatus('Copy the text above manually.')}}>Copy caption &amp; link</button>
   <a className="town-giveaway-free" href={'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(draft.target.url)} target="_blank" rel="noopener noreferrer">Facebook</a>
   <a className="town-giveaway-free" href={'https://twitter.com/intent/tweet?text='+encodeURIComponent(draft.caption)+'&url='+encodeURIComponent(draft.target.url)} target="_blank" rel="noopener noreferrer">X</a>
  </div>
  {status&&<p role="status">{status}</p>}
  <small><a href={entryLink(draft.target)}>🎁 Giveaway entry &amp; official rules</a></small>
 </dialog>;
 return {open,panel,done,status};
}
export default function LocalBusinessShare({target,label='Share for a chance to win a gift card'}:{target:LocalBusinessShareTarget;label?:string}){
 const flow=useLocalBusinessShare();
 return <div className="local-business-share"><button type="button" className="town-giveaway-button" aria-label={target.event?'Share '+target.title:'Share this business: '+target.title} onClick={()=>void flow.open(target)}><Gift size={18} aria-hidden="true"/>{label}</button>{flow.done&&<p role="status">{flow.status} <a href={entryLink(target)}>Giveaway entry &amp; rules</a></p>}{flow.panel}</div>;
}
