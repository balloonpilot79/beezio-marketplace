import { useRef,useState } from 'react';
import { Share2 } from 'lucide-react';
import { dealCardAsset,DEAL_SHARE_INVITE,DEAL_SHARE_RETURN } from '../../shared/dealShareCards';
import { copyTextToClipboard } from '../utils/clipboard';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import './giveawayDiscovery.css';

export default function DailyDealShareButton({path,title,ariaLabel}:{path:string;title:string;ariaLabel?:string}){
 const card=dealCardAsset(path);
 const dialog=useRef<HTMLDialogElement>(null);
 const [status,setStatus]=useState('');
 const [failed,setFailed]=useState(false);
 const [opened,setOpened]=useState(false);
 if(!card)return null;
 const url=SEARCH_ORIGIN+path;
 const caption=title+' · '+DEAL_SHARE_INVITE+' '+DEAL_SHARE_RETURN;
 const preview=typeof window!=='undefined'&&window.location.hostname.endsWith('.pages.dev');
 const open=()=>{setStatus('');setFailed(false);setOpened(true);dialog.current?.showModal()};
 async function share(){
  if(preview){setStatus('This is a preview, not a live deal share.');return;}
  if(navigator.share){try{await navigator.share({title,text:caption,url});return;}catch(e){if((e as Error)?.name==='AbortError')return}}
  setStatus(await copyTextToClipboard(caption+'\n'+url)?'Caption and exact deal link copied.':url);
 }
 return <div className="local-business-share">
  <button type="button" className="town-giveaway-button" aria-label={ariaLabel||'Share '+title} onClick={open}><Share2 size={17} aria-hidden="true"/>Share</button>
  <dialog ref={dialog} className="local-business-share-dialog" aria-label={'Share '+title} onClose={()=>setOpened(false)}>{opened&&<>
   <div className="local-business-share-head"><strong>Share this deal</strong><button type="button" aria-label="Close share preview" onClick={()=>dialog.current?.close()}>×</button></div>
   {!failed&&<img className="local-business-share-image local-social-card" src={card} alt={title+' — Beezio share card'} onError={()=>setFailed(true)}/>}
   <h2>{title}</h2><p>{caption}</p><p className="local-business-share-url">{url}</p>
   {preview?<p>This is a release preview. The live share link will be enabled after approval.</p>:<div className="local-business-share-actions">
    <a className="town-giveaway-button" href={'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url)} target="_blank" rel="noopener noreferrer">Share on Facebook</a>
    <button type="button" className="town-giveaway-button" onClick={()=>void share()}>Share or copy link</button>
    {!failed&&<a className="town-giveaway-free" href={card} download>Save share image</a>}
   </div>}
   {status&&<p role="status">{status}</p>}
  </>}</dialog>
 </div>
}
