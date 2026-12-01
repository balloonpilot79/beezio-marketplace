import { Link } from 'react-router-dom';
import type { Activity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import { publicActivityPhoto } from '../utils/localActivity';

export default function BusinessActivityCards({ rows, stores = [], onStore = false, events = false }: {
  rows: Activity[]; stores?: PublicStore[]; onStore?: boolean; events?: boolean;
}) {
  const byOwner = new Map(stores.filter(store => store.businessOwnerId).map(store => [store.businessOwnerId, store]));
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {rows.map(row => {
        const store = byOwner.get(row.owner_user_id);
        const image = publicActivityPhoto(row.image_url) || store?.cover || store?.image;
        return (
          <article key={row.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900">
            {image && <img src={image} alt="" loading="lazy" decoding="async" className="aspect-[16/9] w-full object-cover" />}
            <div className="space-y-2 p-4">
              {store && <p className="text-sm font-semibold text-slate-600">{store.name}</p>}
              <h3 className="font-bold">{row.title}</h3>
              {events && <p className="text-sm"><time dateTime={row.starts_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.starts_at))}</time></p>}
              <p className="text-sm text-slate-600">{[row.venue, [row.city, row.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
              {row.description && <p className="whitespace-pre-line break-words text-sm">{row.description}</p>}
              <div className="flex flex-wrap gap-3 text-sm font-semibold">
                {row.product_id && <Link className="underline" to={`/product/${row.product_id}`}>Shop this offer</Link>}
                {!onStore && store?.storePath && <Link className="underline" to={store.storePath}>Visit business</Link>}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
