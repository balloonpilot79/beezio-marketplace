import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { businessShareStorage, isBeezioBusinessShareUrl, nextBusinessShareCaption } from '../utils/giveawayShareCaption';
import { copyTextToClipboard } from '../utils/clipboard';

type ShareTarget = { path: string; externalUrl?: never } | { path?: never; externalUrl: string };

export default function ActivityShareButton({ path, externalUrl, title, compact = false, copyOnly = false, onShare }: ShareTarget &
  { title: string; compact?: boolean; copyOnly?: boolean; onShare?: () => void }) {
  const [message, setMessage] = useState('');
  const [manualText, setManualText] = useState('');
  const url = externalUrl ?? SEARCH_ORIGIN + path;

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
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 hover:bg-slate-50 ${compact ? 'w-11 sm:w-auto sm:px-3' : 'px-3'}`}>
      <Share2 size={16} aria-hidden="true" /> <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>{copyOnly ? "Copy link" : "Share"}</span>
    </button>
    {message && <p role="status" className={compact ? 'absolute bottom-0.5 right-2 mt-1 text-[10px] sm:static sm:text-sm' : 'mt-1 text-sm'}>{message}</p>}
    {manualText && <textarea aria-label={`Share text for ${title}`} readOnly value={manualText} rows={4}
      className={`mt-2 block rounded border bg-white p-2 text-sm ${compact ? 'absolute bottom-1 left-2 right-2 z-10 w-[calc(100%-1rem)] sm:static sm:w-full' : 'w-full'}`} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
