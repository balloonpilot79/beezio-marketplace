import './giveawayDiscovery.css';
import { useState } from 'react';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { businessShareStorage, isBeezioBusinessShareUrl, nextBusinessShareCaption } from '../utils/giveawayShareCaption';
import LocalBusinessShare from './LocalBusinessShare';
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


  async function share() {
    setMessage('');
    setManualText('');
    const caption = isBeezioBusinessShareUrl(url) ? nextBusinessShareCaption(title, businessShareStorage()) : '';
    const payload = caption ? url + '\n' + caption : url;
    if (!copyOnly && navigator.share) {
      try {
        await navigator.share({ title, ...(caption ? { text: caption } : {}), url });
        onShare?.();
        return;
      } catch (error) {
        if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
      }
    }
    if (await copyTextToClipboard(payload)) {
      setMessage(caption ? 'Caption and link copied.' : 'Link copied.');
      onShare?.();
    } else setManualText(payload);
  }

  return <div>
    <button type="button" aria-label={`${copyOnly ? "Copy link to" : "Share"} ${title}`} onClick={() => void share()}
      className="bz-card-share-button">
      <span>Share this</span>
    </button>
    {message && <p role="status" className={compact ? 'absolute bottom-0.5 right-2 mt-1 text-[10px] sm:static sm:text-sm' : 'mt-1 text-sm'}>{message}</p>}
    {manualText && <textarea aria-label={`Share text for ${title}`} readOnly value={manualText} rows={4}
      className={`mt-2 block rounded border bg-white p-2 text-sm ${compact ? 'absolute bottom-1 left-2 right-2 z-10 w-[calc(100%-1rem)] sm:static sm:w-full' : 'w-full'}`} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
