import './giveawayDiscovery.css';
import { useState } from 'react';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { businessShareStorage, isBeezioBusinessShareUrl, nextBusinessSharePackage } from '../utils/giveawayShareCaption';
import BusinessEngagement, {businessEngagementTarget,countBusinessShare} from './BusinessEngagement';
import LocalBusinessShare from './LocalBusinessShare';
import {supportedLocalShareUrl} from '../../shared/localShareCard';
import { contentSlug } from '../../shared/townContentPaths';
import { copyTextToClipboard } from '../utils/clipboard';

type ShareTarget = { path: string; externalUrl?: never } | { path?: never; externalUrl: string };

type Props=ShareTarget & {title:string;compact?:boolean;copyOnly?:boolean;onShare?:()=>void; event?:{id:string;city:string;state:string;photo?:string;details?:string}};
export default function ActivityShareButton({ path, externalUrl, title, compact = false, copyOnly = false, onShare, event }:Props) {
  const [message, setMessage] = useState('');
  const [manualText, setManualText] = useState('');
  const url = externalUrl ?? SEARCH_ORIGIN + path;
  if(event&&event.city&&/^[A-Z]{2}$/i.test(event.state)){
    const market=contentSlug(event.city)+'-'+event.state.toLowerCase();
    return <LocalBusinessShare target={{title,url,market,event:event.id,photo:event.photo,details:event.details}}/>;
  }


  if(supportedLocalShareUrl(url)&&!copyOnly&&(!onShare||businessEngagementTarget(url))){
    const u=new URL(url),parts=u.pathname.split('/').filter(Boolean);
    const market=parts[0]==='directory'?parts[2]+'-'+parts[1]:'';
    const listing=parts[0]==='directory'&&/^(node|way|relation)-/.test(parts[3])?parts[3]:undefined;
    const deal=parts[0]==='deals'||parts[3]==='deals';
    return <LocalBusinessShare onShare={onShare} ariaLabel={'Share '+title} target={{title,url,market,listing,category:u.searchParams.get('category')||undefined,page:u.searchParams.get('page')||undefined,deal}}/>;
  }
  async function share() {
    setMessage('');
    setManualText('');
    const packet = isBeezioBusinessShareUrl(url) ? nextBusinessSharePackage(title,url,businessShareStorage()) : {caption:'',url};
    const caption=packet.caption;
    const payload = caption ? packet.url + '\n' + caption : packet.url;
    if (!copyOnly && navigator.share) {
      try {
        await navigator.share({ title, ...(caption ? { text: caption } : {}), url:packet.url });
        void countBusinessShare(url);
        onShare?.();
        return;
      } catch (error) {
        if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
      }
    }
    if (await copyTextToClipboard(payload)) {
      setMessage(caption ? 'Caption and link copied.' : 'Link copied.');
      void countBusinessShare(url);
      onShare?.();
    } else setManualText(payload);
  }

  return <div>
    <button type="button" aria-label={`${copyOnly ? "Copy link to" : "Share"} ${title}`} onClick={() => void share()}
      className="bz-card-share-button">
      <span>Share this</span>
    </button>
    {businessEngagementTarget(url)&&<BusinessEngagement url={url} title={title} />}
    {message && <p role="status" className={compact ? 'absolute bottom-0.5 right-2 mt-1 text-[10px] sm:static sm:text-sm' : 'mt-1 text-sm'}>{message}</p>}
    {manualText && <textarea aria-label={`Share text for ${title}`} readOnly value={manualText} rows={4}
      className={`mt-2 block rounded border bg-white p-2 text-sm ${compact ? 'absolute bottom-1 left-2 right-2 z-10 w-[calc(100%-1rem)] sm:static sm:w-full' : 'w-full'}`} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
