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
    <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-4 ${events ? 'max-sm:gap-2' : ''}`}>
      {rows.map(row => {
        const store = byOwner.get(row.owner_user_id);
        const image = publicActivityPhoto(row.image_url) || store?.cover || store?.image;
        const path = activityPath(events ? 'events' : 'deals', row.id);
        return (
          <article key={row.id} className={`overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 ${events ? 'relative max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center' : ''}`}>
            <Link to={path} aria-label={store ? `${row.title} at ${store.name}` : row.title}
              className={`block hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600 ${events ? 'max-sm:flex max-sm:min-h-[84px] max-sm:items-center max-sm:gap-2.5 max-sm:p-2.5' : ''}`}>
              {image && <img src={image} alt="" loading="lazy" decoding="async"
                className={events
                  ? 'h-14 w-14 shrink-0 rounded-md bg-slate-50 object-cover sm:aspect-[4/3] sm:h-auto sm:w-full sm:rounded-none sm:object-contain'
                  : 'aspect-video w-full object-cover'} />}
              <div className={events ? 'min-w-0 space-y-0.5 sm:space-y-2 sm:p-4' : 'space-y-2 p-4'}>
                {store && <p className={`text-sm font-semibold text-slate-600 ${events ? 'hidden sm:block' : ''}`}>{store.name}</p>}
                {row.beezio_exclusive && <p className="inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950">Only on Beezio</p>}
                <h3 className={`break-words font-bold ${events ? 'max-sm:line-clamp-2 max-sm:text-sm max-sm:leading-tight' : ''}`}>{row.title}</h3>
                {events && <p className="text-xs font-medium sm:text-sm"><time dateTime={row.starts_at}>{eventTime.format(new Date(row.starts_at))}</time></p>}
                <p className={`text-sm text-slate-600 ${events ? 'max-sm:truncate max-sm:text-xs' : ''}`}>{[row.venue, [row.city, row.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
                {row.description && <p className={`whitespace-pre-line break-words text-sm ${events ? 'hidden sm:block' : ''}`}>{row.description}</p>}
              </div>
            </Link>
            <div className={`flex flex-wrap items-center gap-3 px-4 pb-4 text-sm font-semibold ${events ? 'max-sm:p-0 max-sm:pr-2' : ''}`}>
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
