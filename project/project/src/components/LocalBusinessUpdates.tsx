import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { communityLocation } from '../../shared/following';

type Update = { id: string; title: string; business_name: string };

export default function LocalBusinessUpdates({ city, state }: { city?: string; state?: string }) {
  const area = communityLocation(city, state);
  const key = area ? new URLSearchParams({ action: 'updates', city: area.city, state: area.state }).toString() : '';
  const [result, setResult] = useState<{ key: string; updates: Update[] }>();
  useEffect(() => {
    if (!key) return;
    const request = new AbortController();
    fetch('/.netlify/functions/business-community?' + key, { signal: request.signal })
      .then(response => response.ok ? response.json() : null)
      .then(value => {
        if (!request.signal.aborted && Array.isArray(value?.updates)) setResult({ key, updates: value.updates });
      }).catch(() => undefined);
    return () => request.abort();
  }, [key]);
  const updates = result?.key === key ? result.updates : [];
  if (!updates.length || !area) return null;
  return <section className="hm-stores-section" aria-label="Local business updates">
    <div className="hm-section-heading"><h2>What’s new in {area.city}</h2></div>
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {updates.map(update => <li key={update.id} className="rounded-lg border bg-white p-4">
        <p className="text-sm text-slate-600">{update.business_name}</p>
        <Link className="font-semibold underline" to={'/business-updates/' + update.id}>{update.title}</Link>
      </li>)}
    </ul>
  </section>;
}
