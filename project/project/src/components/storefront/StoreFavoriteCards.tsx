import '../giveawayDiscovery.css';
import {useEffect,useRef,useState} from 'react';
import {Share2} from 'lucide-react';
import {favoriteUrl,FAVORITE_SHARE_FACT,type StorefrontFavorite} from '../../../shared/storefrontFavorites';
import {copyTextToClipboard} from '../../utils/clipboard';

function FavoriteShare({item,slug,name}:{item:StorefrontFavorite;slug:string;name:string}){
  const [status,setStatus]=useState('');
  const [opened,setOpened]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const url=favoriteUrl(slug,item.id);
  const title=item.name+' at '+name;
  const text=title+'. '+FAVORITE_SHARE_FACT;
  async function share(){
    if(window.location.hostname.endsWith('.pages.dev')){setStatus('Design preview only. Sharing will be enabled on the approved live page.');return;}
    if(navigator.share){try{await navigator.share({title,text,url});return;}catch(e){if((e as Error)?.name==='AbortError')return;}}
    if(await copyTextToClipboard(text+'\n'+url))setStatus('Favorite link and caption copied.');
    else setStatus(url);
  }
  const preview=typeof window!=='undefined'&&window.location.hostname.endsWith('.pages.dev');
  return <div><button className="store-favorite-share" type="button" aria-label={'Share '+item.name} onClick={()=>{setStatus('');setOpened(true);dialog.current?.showModal()}}><Share2 size={17} aria-hidden="true"/> Share</button>
   <dialog ref={dialog} className="local-business-share-dialog" aria-label={'Share '+item.name} onClose={()=>setOpened(false)}>{opened&&<>
    <div className="local-business-share-head"><strong>Share your favorite</strong><button type="button" aria-label="Close share preview" onClick={()=>dialog.current?.close()}>×</button></div>
    <img className="local-business-share-image local-social-card" src={item.shareImage||item.photo} alt={title+' share preview'}/>
    <h2>{title}</h2><p>{text}</p><p className="local-business-share-url">{url}</p>
    {preview?<p>Preview only. Sharing is enabled after the live release.</p>:<div className="local-business-share-actions">
      <a className="town-giveaway-button" href={'https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(url)} target="_blank" rel="noopener noreferrer">Share on Facebook</a>
      <button className="town-giveaway-button" type="button" onClick={()=>void share()}>Share or copy link</button>
      {item.shareImage&&<a className="town-giveaway-free" href={item.shareImage} target="_blank" rel="noopener noreferrer">Open share image</a>}
    </div>}
    {status&&<p role="status" className="text-xs break-all">{status}</p>}
   </>}</dialog></div>
}
export default function StoreFavoriteCards({items,slug,name,selected}:{items:StorefrontFavorite[];slug:string;name:string;selected?:string|null}){
  useEffect(()=>{if(selected&&items.some(item=>item.id===selected)){document.getElementById('favorite-'+selected)?.scrollIntoView?.({block:'center'});}},[selected,items.length]);
  if(!items.length)return null;
  const visible=selected?items.find(x=>x.id===selected):undefined;
  const ordered=visible?[visible,...items.filter(x=>x.id!==visible.id)]:items;
  return <section className="store-favorite-section" aria-label="Find your favorite"><h2>Find your favorite</h2><p>Explore real favorites from {name}. Check current availability with the business.</p><div className="store-favorite-grid">{ordered.map(item=><article key={item.id} id={'favorite-'+item.id} className={selected===item.id?'store-favorite-card favorite-selected':'store-favorite-card'}><img src={item.photo} alt={item.name} loading="lazy" decoding="async"/><h3>{item.name}</h3>{item.description&&<p>{item.description}</p>}<FavoriteShare item={item} slug={slug} name={name}/></article>)}</div></section>;
}
