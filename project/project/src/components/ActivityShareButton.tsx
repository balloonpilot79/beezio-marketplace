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
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 ${compact ? 'max-sm:w-11 max-sm:px-0' : ''}`}>
      <Share2 size={16} aria-hidden="true" /> <span className={compact ? 'max-sm:sr-only' : undefined}>Share</span>
    </button>
    {message && <p role="status" className={compact ? 'mt-1 text-sm max-sm:absolute max-sm:bottom-0.5 max-sm:right-2 max-sm:text-[10px]' : 'mt-1 text-sm'}>{message}</p>}
    {showLink && <input aria-label={`Link to ${title}`} readOnly value={url}
      className={`mt-2 block w-full rounded border bg-white p-2 text-sm ${compact ? 'max-sm:absolute max-sm:bottom-1 max-sm:left-2 max-sm:right-2 max-sm:z-10 max-sm:w-[calc(100%-1rem)]' : ''}`} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
