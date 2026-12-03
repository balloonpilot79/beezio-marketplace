import { useState } from 'react';
import { Clipboard } from 'lucide-react';

export async function copyDemoLink(url: string) {
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(url); return true; } catch { /* Show a selectable link instead. */ }
  }
  return false;
}

export function CopyLink({ path, label = 'Copy link' }: { path: string; label?: string }) {
  const [feedback, setFeedback] = useState<'copied' | 'manual'>();
  const url = new URL(path, window.location.origin).href;
  return <div className="dt-copy">
    <button className="bz-button bz-button-outline" onClick={async () => setFeedback(await copyDemoLink(url) ? 'copied' : 'manual')}>
      <Clipboard size={16} aria-hidden="true" />{feedback === 'copied' ? 'Link copied' : label}
    </button>
    {feedback === 'manual' && <input aria-label="Link to copy" readOnly value={url} onFocus={event => event.currentTarget.select()} />}
  </div>;
}
