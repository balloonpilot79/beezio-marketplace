import ActivityShareButton from './ActivityShareButton';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { communityLocation } from '../../shared/following';

type Update = { id: string; title: string; business_name: string };

export function useLocalBusinessUpdates(location: DirectoryLocation | null) {
  const area = communityLocation(location?.city, location?.state);
  const key = area ? new URLSearchParams({ action: 'updates', city: area.city, state: area.state }).toString() : '';
  const [result, setResult] = useState<{ key: string; updates: Update[]; failed: boolean }>();
  useEffect(() => {
    if (!key) return;
    const request = new AbortController();
    fetch('/.netlify/functions/business-community?' + key, { signal: request.signal })
      .then(response => response.ok ? response.json() : null)
      .then(value => {
        if (!Array.isArray(value?.updates)) throw new Error('Updates unavailable');
        if (!request.signal.aborted) setResult({ key, updates: value.updates, failed: false });
      }).catch(() => { if (!request.signal.aborted) setResult({ key, updates: [], failed: true }); });
    return () => request.abort();
  }, [key]);
  const current = result?.key === key ? result : undefined;
  return { updates: current?.updates || [], loading: Boolean(key && !current), failed: Boolean(current?.failed) };
}

export default function LocalBusinessUpdates({ location, updates }: { location: DirectoryLocation | null; updates: Update[] }) {
  if (!updates.length || !location) return null;
  return <section className="hm-stores-section" aria-label="Local business updates">
    <div className="hm-section-heading"><h2>What’s new in {location.city}</h2></div>
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {updates.map(update => <li key={update.id} className="rounded-lg border bg-white p-4">
        <p className="text-sm text-slate-600">{update.business_name}</p>
        <Link className="font-semibold underline" to={withDirectoryLocation('/business-updates/' + update.id, location)}>{update.title}</Link>
        <div className="mt-2"><ActivityShareButton path={withDirectoryLocation('/business-updates/' + update.id, location)} title={update.title} /></div>
      </li>)}
    </ul>
  </section>;
}
