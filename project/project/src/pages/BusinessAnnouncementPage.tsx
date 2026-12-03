import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata';
import ActivityShareButton from '../components/ActivityShareButton';
import FollowBusinessButton from '../components/FollowBusinessButton';
import NearbyBusinessDiscovery from '../components/NearbyBusinessDiscovery';
import { usePublicStores } from '../hooks/usePublicStores';
import { useSearchHead } from '../hooks/useSearchHead';
import PublicLayout from '../components/layout/PublicLayout';
import { followingRequest, trackFollowActivity } from '../lib/businessFollows';

type Announcement = { title: string; body: string; page_slug: string; created_at: string; business_name: string | null; city: string; state: string };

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
  const { stores } = usePublicStores();
  const path = '/business-updates/' + id;
  const owner = stores.find(store => store.slug === announcement?.page_slug)?.businessOwnerId;
  useEffect(() => {
    if (announcement) trackFollowActivity('listing', { item: id, source: 'announcement' });
  }, [announcement, id]);
  useSearchHead(announcement ? {
    title: announcement.title + ' | Beezio', description: plainText(announcement.body).slice(0, 300),
    canonical: SEARCH_ORIGIN + path, content: '',
  } : null);
  return <PublicLayout contentClassName="max-w-3xl">
    {announcement ? <article className="space-y-4">
      <Link className="underline" to={'/store/' + announcement.page_slug}>{announcement.business_name || "Visit the business"}</Link>
      <h1 className="break-words text-3xl font-bold">{announcement.title}</h1>
      <p className="whitespace-pre-wrap break-words">{announcement.body}</p>
      <ActivityShareButton key={id} path={path} title={announcement.title}
        onShare={() => trackFollowActivity('share', { store: announcement.page_slug })} />
      <FollowBusinessButton slug={announcement.page_slug} name={announcement.business_name || 'This business'} />
      <NearbyBusinessDiscovery city={announcement.city} state={announcement.state} stores={stores}
        owner={owner} item={id} source="announcement" />
    </article> : <p role="status">{announcement === null ? 'This announcement is unavailable.' : 'Loading announcement…'}</p>}
  </PublicLayout>;
}
