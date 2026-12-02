import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { followingRequest } from '../lib/businessFollows';

type Announcement = { title: string; body: string; page_slug: string; created_at: string };

export default function BusinessAnnouncementPage() {
  const { id = '' } = useParams();
  const [result, setResult] = useState<{ id: string; value: Announcement | null }>();
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    void followingRequest<{ announcement: Announcement }>('announcement', { id }, undefined, signal, true)
      .then(data => { if (!signal.aborted) setResult({ id, value: data.announcement }); })
      .catch(() => { if (!signal.aborted) setResult({ id, value: null }); });
    return () => controller.abort();
  }, [id]);
  const announcement = result?.id === id ? result.value : undefined;
  return <PublicLayout contentClassName="max-w-3xl">
    {announcement ? <article className="space-y-4">
      <Link className="underline" to={'/store/' + announcement.page_slug}>Visit the business</Link>
      <h1 className="break-words text-3xl font-bold">{announcement.title}</h1>
      <p className="whitespace-pre-wrap break-words">{announcement.body}</p>
    </article> : <p role="status">{announcement === null ? 'This announcement is unavailable.' : 'Loading announcement…'}</p>}
  </PublicLayout>;
}
