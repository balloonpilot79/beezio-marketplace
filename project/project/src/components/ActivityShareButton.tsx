import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';

export default function ActivityShareButton({ path, title }: { path: string; title: string }) {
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
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50">
      <Share2 size={16} aria-hidden="true" /> Share
    </button>
    {message && <p role="status" className="mt-1 text-sm">{message}</p>}
    {showLink && <input aria-label={`Link to ${title}`} readOnly value={url}
      className="mt-2 block w-full rounded border p-2 text-sm" onFocus={event => event.currentTarget.select()} />}
  </div>;
}
