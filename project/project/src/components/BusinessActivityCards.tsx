import { CalendarDays } from 'lucide-react';
import { LocalDealIllustration } from './LocalDealVisual';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { activityPath, type PublicActivity } from '../../shared/publicBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { publicActivityPhoto, activityDescription } from '../utils/localActivity';
import ActivityShareButton from './ActivityShareButton';
import { specialTime } from '../utils/townSpecials';

const eventTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function BusinessActivityCards({ rows, stores = [], onStore = false, events = false, home = false, horizontal = false, location = null, pathFor, imageFor, canShare, showDealEnd = false, photosOnly = false }: {
  rows: PublicActivity[]; stores?: PublicStore[]; onStore?: boolean; events?: boolean; home?: boolean; horizontal?: boolean; location?: DirectoryLocation | null;
  pathFor?: (row: PublicActivity) => string;
  imageFor?: (row: PublicActivity, className: string) => ReactNode;
  showDealEnd?: boolean; photosOnly?: boolean;
  canShare?: (row: PublicActivity) => boolean;
}) {
  const compact = events || home;
  const byOwner = new Map(stores.filter(store => store.businessOwnerId).map(store => [store.businessOwnerId, store]));
  return (
    <div className={`grid ${home ? horizontal ? 'hm-activity-list' : 'hm-local-card-grid' : 'sm:grid-cols-2 lg:grid-cols-4'} ${compact ? 'gap-2 sm:gap-4' : 'gap-4'}`}>
      {rows.map(row => {
        const store = byOwner.get(row.owner_user_id);
        const path = pathFor?.(row) ?? withDirectoryLocation(activityPath(events ? 'events' : 'deals', row.id), location);
        const description = activityDescription(row.description, events);
        const imageClass = horizontal ? 'hm-activity-flyer' : compact
          ? `h-14 w-14 shrink-0 rounded-md bg-slate-50 object-cover sm:h-auto sm:w-full sm:rounded-none ${row.image_url ? 'sm:aspect-[4/3] sm:object-contain' : 'sm:aspect-video'}`
          : 'aspect-video w-full object-cover';
        const fallback = <article className="bz-panel overflow-hidden">
          <Link to={path} className="block">
            {events ? <div className="bz-event-date-art"><CalendarDays size={25} aria-hidden="true" />
              {!Number.isFinite(Date.parse(row.starts_at)) && <span>Local event</span>}
              {Number.isFinite(Date.parse(row.starts_at)) && <time dateTime={row.starts_at}>{eventTime.format(new Date(row.starts_at))}</time>}</div>
              : <LocalDealIllustration label="Local offer" />}
            <div className="space-y-1 p-4">
              <h3 className="font-bold">{row.title}</h3>
              <p className="text-sm text-slate-600">{[row.venue, row.city, row.state].filter(Boolean).join(' · ')}</p>
              {description && <p className="text-sm">{description}</p>}
              <p className="text-sm font-semibold underline">{events ? 'Event details' : 'View offer'}</p>
            </div>
          </Link>
          {(canShare?.(row) ?? true) && <div className="px-4 pb-3"><ActivityShareButton path={path} title={row.title} event={events?{id:row.id,city:row.city,state:row.state,photo:publicActivityPhoto(row.image_url),details:[row.venue,[row.city,row.state].filter(Boolean).join(", "),(Number.isFinite(Date.parse(row.starts_at))?eventTime.format(new Date(row.starts_at)):"")].filter(Boolean).join(" · ")}:undefined} compact /></div>}
          {!onStore && store?.storePath && <Link className="bz-text-link mx-4 mb-3 inline-block" to={withDirectoryLocation(store.storePath, location)}>Visit business</Link>}
          {row.product_id && <Link className="bz-text-link mx-4 mb-3 inline-block" to={withDirectoryLocation(`/product/${row.product_id}`, location)}>Shop this offer</Link>}
        </article>;
        return (
          <PhotoFirstTownEntry key={row.id} photos={[publicActivityPhoto(row.image_url), store?.cover, store?.image]} fallback={photosOnly ? null : fallback}>
          {(photo, onError) => <article className={`overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 ${home ? 'hm-activity-card' : ''} ${horizontal ? 'hm-activity-horizontal' : ''} ${compact ? 'relative grid grid-cols-[minmax(0,1fr)_auto] items-center sm:block' : ''}`}>
            <Link to={path} aria-label={store ? `${row.title} at ${store.name}` : row.title}
              className={`hm-activity-link hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${compact ? 'flex min-h-[84px] items-center gap-2.5 p-2.5 sm:block sm:min-h-0 sm:p-0' : 'block'}`}>
              {imageFor && imageFor(row, imageClass) || <img src={photo} alt="" loading="lazy" decoding="async" className={imageClass} onError={onError} />}
              <div className={compact ? 'hm-activity-copy min-w-0 space-y-0.5 sm:space-y-2 sm:p-4' : 'space-y-2 p-4'}>
                {store && <p className={`text-sm font-semibold text-slate-600 ${compact ? 'hidden sm:block' : ''}`}>{store.name}</p>}
                {row.beezio_exclusive && <p className="inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950">Only on Beezio</p>}
                <h3 className={`break-words font-bold ${compact ? 'line-clamp-2 text-sm leading-tight sm:line-clamp-none sm:text-base sm:leading-normal' : ''}`}>{row.title}</h3>
                {showDealEnd && Number.isFinite(Date.parse(row.ends_at)) && <p className="text-xs text-slate-600">Ends <time dateTime={row.ends_at}>{specialTime(Date.parse(row.ends_at))}</time></p>}
                {showDealEnd && !row.product_id && <p className="text-xs font-semibold underline">View offer</p>}
                {events && <p className="text-xs font-medium sm:text-sm"><time dateTime={row.starts_at}>{eventTime.format(new Date(row.starts_at))}</time></p>}
                <p className={`text-slate-600 ${compact ? 'truncate text-xs sm:overflow-visible sm:whitespace-normal sm:text-sm' : 'text-sm'}`}>{[row.venue, [row.city, row.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
                {description && <p className={`hm-activity-description whitespace-pre-line break-words text-sm ${compact ? 'hidden sm:block' : ''}`}>{description}</p>}
              </div>
            </Link>
            <div className={`hm-activity-actions flex flex-wrap items-center gap-3 text-sm font-semibold ${compact ? 'pr-2 sm:px-4 sm:pb-4' : 'px-4 pb-4'}`}>
              {(canShare?.(row) ?? true) && <ActivityShareButton path={path} title={row.title} event={events?{id:row.id,city:row.city,state:row.state,photo:publicActivityPhoto(row.image_url),details:[row.venue,[row.city,row.state].filter(Boolean).join(", "),(Number.isFinite(Date.parse(row.starts_at))?eventTime.format(new Date(row.starts_at)):"")].filter(Boolean).join(" · ")}:undefined} compact={compact} />}
              {row.product_id && <Link className="underline" to={withDirectoryLocation(`/product/${row.product_id}`, location)}>Shop this offer</Link>}
              {!onStore && store?.storePath && <Link className={compact ? "hm-activity-store-link hidden underline sm:inline" : "underline"} to={withDirectoryLocation(store.storePath, location)}>Visit business</Link>}
            </div>
          </article>}
          </PhotoFirstTownEntry>
        );
      })}
    </div>
  );
}
