import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import {useEffect,useRef,useState} from 'react';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import {Gift,Share2} from 'lucide-react';
import {nextBusinessSharePackage,businessShareStorage} from '../utils/giveawayShareCaption';
import {copyTextToClipboard} from '../utils/clipboard';
import {supabase} from '../lib/supabase';
import './giveawayDiscovery.css';
import {localShareImageUrl,shareGiveawayOpen,SHARE_GIVEAWAY_END,supportedLocalShareUrl} from '../../shared/localShareCard';
import {giveawayEntryHref,giveawayShareHint} from '../utils/giveawayEntry';
import BusinessEngagement, {countBusinessShare} from './BusinessEngagement';
import GiveawayEntryPanel from './GiveawayEntryPanel';

export type LocalBusinessShareTarget={title:string;url:string;market:string;store?:string;listing?:string;category?:string;page?:string;photo?:string;event?:string;deal?:boolean;details?:string;photoCredit?:string;photoCreditLinks?:{href:string;label:string}[]};
export const businessGiveawayShareLabel='Share & enter to win $25';
export function businessGiveawayShareOpen(target:LocalBusinessShareTarget,now=Date.now()){
 if(target.event||target.deal||!shareGiveawayOpen(now))return false;
 const hint=giveawayShareHint(target.url,target.market);
 return !!(hint.store||hint.listing);
}

type Completion='native_share'|'copy_link';
const entryLink=(target:LocalBusinessShareTarget)=>giveawayEntryHref(giveawayShareHint(target.url,target.market));
export async function recordLocalShare(target:LocalBusinessShareTarget,completion:Completion){
 const targetHint=giveawayShareHint(target.url,target.market);
 if(!targetHint.market||(!targetHint.store&&!targetHint.listing&&!targetHint.event&&!targetHint.deal))return;
 try{
  const {data}=await supabase.auth.getSession();if(!data.session)return;
  await fetch('/.netlify/functions/discover-giveaway',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({action:'track_share',eventId:crypto.randomUUID(),completion,targetHint}),keepalive:true});
 }catch{/* Analytics never prevents normal sharing. */}
}
export function useLocalBusinessShare(onShare?:()=>void){
 const [draft,setDraft]=useState<{target:LocalBusinessShareTarget;caption:string;index:number;shareUrl:string;giveaway:boolean}|null>(null),[done,setDone]=useState(false),[status,setStatus]=useState(''),[entry,setEntry]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(draft&&dialog.current&&!dialog.current.open){try{dialog.current.showModal()}catch{dialog.current.setAttribute('open','');dialog.current.classList.add('share-dialog-fallback')}}},[draft]);
 const close=()=>{try{dialog.current?.close()}catch{}setDraft(null)};
 const native=async(t:LocalBusinessShareTarget,caption:string,url:string)=>{
  if(typeof navigator.share!=='function')return false;
  try{await navigator.share({title:t.title,text:caption,url});trackVisitorAction('share_channel_click',{item_kind:kind(t),action_kind:'native'});void recordLocalShare(t,'native_share');if(!t.deal&&!t.event)void countBusinessShare(t.url);onShare?.();setDone(true);setStatus('Share sent to your chosen app.');return true}
  catch(e){if(e&&typeof e==='object'&&'name' in e&&e.name==='AbortError')return true;setStatus('Sharing is unavailable in this app. Use Facebook or copy the link below.');return false}
 };
 const kind=(t:LocalBusinessShareTarget)=>t.event?'event':t.deal?'deal':'business';
 const open=async(target:LocalBusinessShareTarget,giveaway=false)=>{
  trackVisitorAction('share_preview_open',{item_kind:kind(target)});
  const showGiveaway=giveaway&&businessGiveawayShareOpen(target);
  setDone(false);setStatus('');setEntry(showGiveaway);
  if(showGiveaway)trackVisitorAction('giveaway_entry_open',{item_kind:'business'});
  const packet=nextBusinessSharePackage(target.title,target.url,businessShareStorage());
  const caption=(target.event&&target.details?target.details+'\n\n':'')+packet.caption;
  // A social app can discard native text. Show the exact promotional card and
  // explicit channels instead of immediately sending the guest to a bare composer.
  setDraft({target,caption,index:packet.index,shareUrl:packet.url,giveaway:showGiveaway});
 };
 const panel=draft&&<dialog ref={dialog} className="local-business-share-dialog" aria-label={draft.target.event?"Share local event":draft.target.deal?"Share local deal":"Share local business"} onClose={()=>setDraft(null)}>
  <div className="local-business-share-head"><strong>{draft.target.event?"Share this event":draft.target.deal?"Share this deal":"Share this business"}</strong><button type="button" onClick={close} aria-label="Close share preview">×</button></div>
  {(supportedLocalShareUrl(draft.target.url)||draft.target.photo)&&<img className="local-business-share-image local-social-card" src={supportedLocalShareUrl(draft.target.url)?localShareImageUrl(draft.target.url,draft.index):draft.target.photo} alt="Beezio social share card" onError={e=>{if(draft.target.photo&&e.currentTarget.src!==draft.target.photo)e.currentTarget.src=draft.target.photo;else e.currentTarget.hidden=true}}/>}
  <h2>{draft.target.title}</h2>{draft.target.photoCredit&&<small className="local-business-share-credit">{draft.target.photoCredit} {draft.target.photoCreditLinks?.map((link,index)=><a key={link.href} href={link.href} target="_blank" rel="noreferrer" aria-label={link.label}>{index===0?'Source':'License'} </a>)}</small>}{draft.target.details&&<p>{draft.target.details}</p>}<p className="local-business-share-url">{draft.shareUrl}</p>
  {draft.giveaway&&<GiveawayEntryPanel hint={giveawayShareHint(draft.target.url,draft.target.market)} placement="business-share"/>}
  <p className="local-business-share-caption">{draft.caption}</p>
  {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&!draft.giveaway&&<div className="share-giveaway-info"><button className="town-giveaway-button" type="button" onClick={()=>{if(!entry)trackVisitorAction('giveaway_entry_open',{item_kind:kind(draft.target)});setEntry(v=>!v)}} aria-expanded={entry}><Gift size={18} aria-hidden="true"/>{entry?'Hide giveaway entry':'Enter giveaway on Beezio'}</button>
   {!entry&&<p>Enter free on Beezio. No purchase, sharing, tagging or following required. Sharing outside Beezio does not award tickets.</p>}
   {entry&&<GiveawayEntryPanel hint={giveawayShareHint(draft.target.url,draft.target.market)}/>}
  </div>}
  <div className="local-business-share-actions">
   <a className="town-giveaway-button" onClick={()=>trackVisitorAction('share_channel_click',{item_kind:kind(draft.target),action_kind:'facebook'})} href={'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(draft.shareUrl)} target="_blank" rel="noopener noreferrer">Share on Facebook</a>
   {typeof navigator!=='undefined'&&typeof navigator.share==='function'&&<button className="town-giveaway-button" type="button" onClick={()=>void native(draft.target,draft.caption,draft.shareUrl)}>Share to another app…</button>}
   <button className="town-giveaway-free" type="button" onClick={async()=>{if(await copyTextToClipboard(draft.shareUrl+'\n\n'+draft.caption)){trackVisitorAction('share_link_copied',{item_kind:kind(draft.target),action_kind:'copy'});void recordLocalShare(draft.target,'copy_link');if(!draft.target.deal&&!draft.target.event)void countBusinessShare(draft.target.url);onShare?.();setDone(true);setStatus('Caption and link copied.')}else setStatus('Copy the text above manually.')}}>Copy caption &amp; link</button>
   <a className="town-giveaway-free" onClick={()=>trackVisitorAction('share_channel_click',{item_kind:kind(draft.target),action_kind:'x'})} href={'https://twitter.com/intent/tweet?text='+encodeURIComponent(draft.caption)+'&url='+encodeURIComponent(draft.shareUrl)} target="_blank" rel="noopener noreferrer">X</a>
   {supportedLocalShareUrl(draft.target.url)&&<a className="town-giveaway-free" href={localShareImageUrl(draft.target.url,draft.index)} target="_blank" rel="noopener noreferrer">Open / save share image</a>}
  </div>
  {status&&<p role="status">{status}</p>}
  {status==="Copy the text above manually."&&<textarea className="local-business-share-caption" aria-label="Text and link to copy" readOnly value={draft.shareUrl+"\n\n"+draft.caption} onFocus={e=>e.currentTarget.select()}/>}
  {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&<small><a href={entryLink(draft.target)}>Giveaway entry &amp; official rules on Beezio</a></small>}
 </dialog>;
 return {open,panel,done,status};
}
export default function LocalBusinessShare({target,label='Share this so people can see it better',ariaLabel,onShare,showEngagement=true}:{target:LocalBusinessShareTarget;label?:string;ariaLabel?:string;onShare?:()=>void;showEngagement?:boolean}){
 const flow=useLocalBusinessShare(onShare);
 const [currentTime,setCurrentTime]=useState(Date.now);
 // Refresh already-open pages after the campaign closes without polling the API.
 useEffect(()=>{
  if(!businessGiveawayShareOpen(target))return;
  const refresh=()=>setCurrentTime(Date.now());
  let timer:ReturnType<typeof setTimeout>;
  const arm=()=>{
   const remaining=SHARE_GIVEAWAY_END-Date.now();
   if(remaining<=0){refresh();return;}
   timer=setTimeout(arm,Math.min(remaining,2_147_483_647));
  };
  arm();
  window.addEventListener?.('focus',refresh);
  return()=>{clearTimeout(timer);window.removeEventListener?.('focus',refresh)};
 },[target.url,target.market,target.event,target.deal]);
 const giveaway=businessGiveawayShareOpen(target,currentTime);
 return <div className="local-business-share"><button type="button" className={giveaway?"town-giveaway-button business-giveaway-share":"town-giveaway-button"} aria-label={giveaway?businessGiveawayShareLabel+': '+target.title:ariaLabel||(target.event||target.deal?'Share '+target.title:'Share this business: '+target.title)} onClick={()=>void flow.open(target,giveaway)}><Share2 size={17} aria-hidden="true"/>{giveaway&&<Gift size={18} aria-hidden="true"/>}{giveaway?<span>{businessGiveawayShareLabel}</span>:label}</button>{showEngagement&&!target.event&&!target.deal&&<BusinessEngagement key={target.url} url={target.url} title={target.title}/>}{flow.done&&<p role="status">{flow.status} {NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&<a href={entryLink(target)}>Giveaway entry &amp; rules</a>}</p>}{flow.panel}</div>;
}
