import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';

export default function ActivityShareButton({ path, title, compact = false }: { path: string; title: string; compact?: boolean }) {
  const [message, setMessage] = useState('');
  const [showLink, setShowLink] = useState(false);
  const url = SEARCH_ORIGIN + path;

  async function share() {
    setMessage('');
    setShowLink(false);
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link copied.');
    } catch {
      setShowLink(true);
    }
  }

  return <div>
    <button type="button" aria-label={`Share ${title}`} onClick={() => void share()}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900 hover:bg-slate-50 ${compact ? 'w-11 sm:w-auto sm:px-3' : 'px-3'}`}>
      <Share2 size={16} aria-hidden="true" /> <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>Share</span>
    </button>
    {message && <p role="status" className={compact ? 'absolute bottom-0.5 right-2 mt-1 text-[10px] sm:static sm:text-sm' : 'mt-1 text-sm'}>{message}</p>}
    {showLink && <input aria-label={`Link to ${title}`} readOnly value={url}
      className={`mt-2 block rounded border bg-white p-2 text-sm ${compact ? 'absolute bottom-1 left-2 right-2 z-10 w-[calc(100%-1rem)] sm:static sm:w-full' : 'w-full'}`} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
