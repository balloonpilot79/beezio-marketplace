import { Link } from 'react-router-dom';
import { activityPath, type PublicActivity } from '../../shared/publicBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import { publicActivityPhoto } from '../utils/localActivity';
import ActivityShareButton from './ActivityShareButton';

export default function BusinessActivityCards({ rows, stores = [], onStore = false, events = false }: {
  rows: PublicActivity[]; stores?: PublicStore[]; onStore?: boolean; events?: boolean;
}) {
  const byOwner = new Map(stores.filter(store => store.businessOwnerId).map(store => [store.businessOwnerId, store]));
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {rows.map(row => {
        const store = byOwner.get(row.owner_user_id);
        const image = publicActivityPhoto(row.image_url) || store?.cover || store?.image;
        const path = activityPath(events ? 'events' : 'deals', row.id);
        return (
          <article key={row.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900">
            <Link to={path} aria-label={store ? `${row.title} at ${store.name}` : row.title} className="block hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600">
              {image && <img src={image} alt="" loading="lazy" decoding="async" className={events && row.image_url ? 'aspect-[4/3] w-full bg-slate-50 object-contain' : 'aspect-video w-full object-cover'} />}
              <div className="space-y-2 p-4">
                {store && <p className="text-sm font-semibold text-slate-600">{store.name}</p>}
                {row.beezio_exclusive && <p className="inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950">Only on Beezio</p>}
                <h3 className="font-bold">{row.title}</h3>
                {events && <p className="text-sm"><time dateTime={row.starts_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.starts_at))}</time></p>}
                <p className="text-sm text-slate-600">{[row.venue, [row.city, row.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
                {row.description && <p className="whitespace-pre-line break-words text-sm">{row.description}</p>}
              </div>
            </Link>
            <div className="flex flex-wrap items-center gap-3 px-4 pb-4 text-sm font-semibold">
              <ActivityShareButton path={path} title={row.title} />
              {row.product_id && <Link className="underline" to={`/product/${row.product_id}`}>Shop this offer</Link>}
              {!onStore && store?.storePath && <Link className="underline" to={store.storePath}>Visit business</Link>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
