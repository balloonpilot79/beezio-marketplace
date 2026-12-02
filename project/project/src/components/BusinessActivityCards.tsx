import { Link } from 'react-router-dom';
import { activityPath, type PublicActivity } from '../../shared/publicBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import { publicActivityPhoto } from '../utils/localActivity';
import ActivityShareButton from './ActivityShareButton';

const eventTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function BusinessActivityCards({ rows, stores = [], onStore = false, events = false }: {
  rows: PublicActivity[]; stores?: PublicStore[]; onStore?: boolean; events?: boolean;
}) {
  const byOwner = new Map(stores.filter(store => store.businessOwnerId).map(store => [store.businessOwnerId, store]));
  return (
    <div className={`grid sm:grid-cols-2 lg:grid-cols-4 ${events ? 'gap-2 sm:gap-4' : 'gap-4'}`}>
      {rows.map(row => {
        const store = byOwner.get(row.owner_user_id);
        const image = publicActivityPhoto(row.image_url) || store?.cover || store?.image;
        const path = activityPath(events ? 'events' : 'deals', row.id);
        return (
          <article key={row.id} className={`overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 ${events ? 'relative grid grid-cols-[minmax(0,1fr)_auto] items-center sm:block' : ''}`}>
            <Link to={path} aria-label={store ? `${row.title} at ${store.name}` : row.title}
              className={`hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${events ? 'flex min-h-[84px] items-center gap-2.5 p-2.5 sm:block sm:min-h-0 sm:p-0' : 'block'}`}>
              {image && <img src={image} alt="" loading="lazy" decoding="async"
                className={events
                  ? `h-14 w-14 shrink-0 rounded-md bg-slate-50 object-cover sm:h-auto sm:w-full sm:rounded-none ${row.image_url ? 'sm:aspect-[4/3] sm:object-contain' : 'sm:aspect-video'}`
                  : 'aspect-video w-full object-cover'} />}
              <div className={events ? 'min-w-0 space-y-0.5 sm:space-y-2 sm:p-4' : 'space-y-2 p-4'}>
                {store && <p className={`text-sm font-semibold text-slate-600 ${events ? 'hidden sm:block' : ''}`}>{store.name}</p>}
                {row.beezio_exclusive && <p className="inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950">Only on Beezio</p>}
                <h3 className={`break-words font-bold ${events ? 'line-clamp-2 text-sm leading-tight sm:line-clamp-none sm:text-base sm:leading-normal' : ''}`}>{row.title}</h3>
                {events && <p className="text-xs font-medium sm:text-sm"><time dateTime={row.starts_at}>{eventTime.format(new Date(row.starts_at))}</time></p>}
                <p className={`text-slate-600 ${events ? 'truncate text-xs sm:overflow-visible sm:whitespace-normal sm:text-sm' : 'text-sm'}`}>{[row.venue, [row.city, row.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
                {row.description && <p className={`whitespace-pre-line break-words text-sm ${events ? 'hidden sm:block' : ''}`}>{row.description}</p>}
              </div>
            </Link>
            <div className={`flex flex-wrap items-center gap-3 text-sm font-semibold ${events ? 'pr-2 sm:px-4 sm:pb-4' : 'px-4 pb-4'}`}>
              <ActivityShareButton path={path} title={row.title} compact={events} />
              {row.product_id && <Link className="underline" to={`/product/${row.product_id}`}>Shop this offer</Link>}
              {!onStore && store?.storePath && <Link className={events ? "hidden underline sm:inline" : "underline"} to={store.storePath}>Visit business</Link>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
