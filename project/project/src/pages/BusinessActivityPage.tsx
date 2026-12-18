import NearbyBusinessDiscovery from '../components/NearbyBusinessDiscovery';
import FollowBusinessButton from '../components/FollowBusinessButton';
import { trackFollowActivity } from '../lib/businessFollows';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { listingPath } from '../../shared/classifiedListings';
import { activityPath, eventCategories, isActivityId, type ActivityKind, type PublicActivity } from '../../shared/publicBusinessActivity';
import { plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata';
import ActivityShareButton from '../components/ActivityShareButton';
import PublicLayout from '../components/layout/PublicLayout';
import { usePublicStores } from '../hooks/usePublicStores';
import { useSearchHead } from '../hooks/useSearchHead';
import { readDirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { publicWebUrl } from '../../shared/publicWebUrl';
import { activityDescription, publicActivityPhoto } from '../utils/localActivity';

type Result = { id: string; kind: ActivityKind; row?: PublicActivity; failed?: boolean };
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });

export default function BusinessActivityPage({ kind }: { kind: ActivityKind }) {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const browsingArea = readDirectoryLocation(params);
  const validId = isActivityId(id);
  const [result, setResult] = useState<Result>();
  const current = result?.id === id && result.kind === kind ? result : undefined;
  const row = current?.row;
  const [attempt, setAttempt] = useState(0);
  const { stores } = usePublicStores();
  const store = row && stores.find(store => store.businessOwnerId === row.owner_user_id && store.storePath);
  const isEvent = kind === 'events';
  const label = isEvent ? 'Event' : 'Deal';
  const path = activityPath(kind, id);
  const eventUrl = isEvent ? publicWebUrl(row?.event_url) : undefined;
  const eventCategory = row?.event_category && eventCategories[row.event_category];
  const image = publicActivityPhoto(row?.image_url) || store?.cover || store?.image;
  const publicId = row?.id;
  useEffect(() => {
    if (publicId) trackFollowActivity('listing', { item: publicId, source: isEvent ? 'event' : 'promotion' });
  }, [publicId, isEvent]);
  const area = row ? [row.city, row.state].filter(Boolean).join(', ') : '';
  const community = row?.event_type === 'community';
  const backPath = withDirectoryLocation(community ? '/events?category=community' : `/${kind}`, browsingArea || row || null);

  useEffect(() => {
    if (!validId) return;
    const controller = new AbortController();
    const url = '/.netlify/functions/public-business-activity?' + new URLSearchParams({ kind, id });
    fetch(url, { signal: controller.signal }).then(async response => {
      if (response.status === 404) return undefined;
      if (!response.ok) throw new Error('Listing load failed');
      return (await response.json()).activity as PublicActivity;
    }).then(row => {
      if (!controller.signal.aborted) setResult({ id, kind, row });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ id, kind, failed: true });
    });
    return () => controller.abort();
  }, [id, kind, attempt, validId]);

  useSearchHead(row ? {
    title: row.title + ' | Beezio',
    description: plainText(row.description || area).slice(0, 300),
    canonical: SEARCH_ORIGIN + path,
    content: '',
    image,
  } : null);

  return <PublicLayout contentClassName="max-w-3xl">
    <Link className="bz-text-link" to={backPath}>{isEvent ? 'Browse events' : 'Browse deals'}</Link>
    {row ? <article className="mt-5 space-y-5">
      <div>
        <p className="text-sm font-semibold text-slate-600">{community ? 'Community event' : row.classified_listing_id ? 'Open house' : isEvent ? eventCategory || 'Upcoming event' : 'Local deal'}</p>
        <h1 className="mt-1 break-words text-3xl font-bold sm:text-5xl">{row.title}</h1>
        {store && <p className="mt-2 text-slate-600">{store.name}</p>}
        {row.beezio_exclusive && <p className="mt-2 inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-950">Only on Beezio</p>}
      </div>
      {image && <img src={image} alt="" className="max-h-[30rem] w-full rounded-xl bg-white object-contain" />}
      <div className="space-y-2 text-slate-700">
        {isEvent && <p><strong>Starts </strong><time dateTime={row.starts_at}>{dateTime.format(new Date(row.starts_at))}</time></p>}
        <p><strong>{isEvent ? 'Ends ' : 'Available until '}</strong><time dateTime={row.ends_at}>{dateTime.format(new Date(row.ends_at))}</time></p>
        {(row.venue || area) && <p>{[row.venue, area].filter(Boolean).join(' · ')}</p>}
      </div>
      {row.description && <p className="whitespace-pre-line break-words">{activityDescription(row.description, isEvent)}</p>}
      <div className="flex flex-wrap items-center gap-4">
        {eventUrl && <a className="bz-text-link" href={eventUrl}>Official tickets or event information</a>}
        <ActivityShareButton key={id} path={path} title={row.title} event={isEvent?{id:row.id,city:row.city,state:row.state,photo:image,details:[row.venue,area,dateTime.format(new Date(row.starts_at))].filter(Boolean).join(" · ")}:undefined} />
        {row.classified_listing_id && <Link className="bz-text-link" to={listingPath('property', row.classified_listing_id)}>View property</Link>}
        {row.product_id && <Link className="bz-text-link" to={`/product/${row.product_id}`}>Shop this offer</Link>}
        {store?.storePath && <Link className="bz-text-link" to={withDirectoryLocation(store.storePath, browsingArea)}>Visit {store.name}</Link>}
      </div>
      {store?.slug ? <FollowBusinessButton slug={store.slug} name={store.name} />
        : <FollowBusinessButton listing={row.id} source={isEvent ? 'event' : 'promotion'} name="This business" />}
      <NearbyBusinessDiscovery city={row.city} state={row.state} stores={stores} owner={row.owner_user_id}
        item={row.id} source={isEvent ? 'event' : 'promotion'} />
    </article> : !validId || (current && !current.failed) ? (
      <p className="mt-5">{label} unavailable. It may have ended or been removed.</p>
    ) : current?.failed ? (
      <p role="alert" className="mt-5">Couldn’t load this {label.toLowerCase()}. <button type="button" className="underline" onClick={() => {
        setResult(undefined);
        setAttempt(value => value + 1);
      }}>Try again</button></p>
    ) : <p role="status" className="mt-5">Loading {label.toLowerCase()}…</p>}
  </PublicLayout>;
}
