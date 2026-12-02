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
        const storePath = !onStore ? store?.storePath : undefined;
        const cardContent = (
          <>
            {image && <img src={image} alt="" loading="lazy" decoding="async" className={events && row.image_url ? "aspect-[4/3] w-full bg-slate-50 object-contain" : "aspect-[16/9] w-full object-cover"} />}
            <div className="space-y-2 p-4">
              {store && <p className="text-sm font-semibold text-slate-600">{store.name}</p>}
              {row.beezio_exclusive && <p className="inline-block rounded-full bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950">Only on Beezio</p>}
              <h3 className="font-bold">{row.title}</h3>
              {events && <p className="text-sm"><time dateTime={row.starts_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.starts_at))}</time></p>}
              <p className="text-sm text-slate-600">{[row.venue, [row.city, row.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
              {row.description && <p className="whitespace-pre-line break-words text-sm">{row.description}</p>}
              {storePath && <span className="inline-block text-sm font-semibold underline">Visit business</span>}
            </div>
          </>
        );
        return (
          <article key={row.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900">
            {storePath ? (
              <Link to={storePath} aria-label={`${row.title} at ${store?.name}`}
                className="block hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600">
                {cardContent}
              </Link>
            ) : cardContent}
            {row.product_id && (
              <Link className="inline-block px-4 pb-4 text-sm font-semibold underline"
                to={`/product/${row.product_id}`}>Shop this offer</Link>
            )}
          </article>
        );
      })}
    </div>
  );
}
