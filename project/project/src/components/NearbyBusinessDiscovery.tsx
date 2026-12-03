import { Link } from 'react-router-dom';
import { communityLocation } from '../../shared/following';
import type { PublicStore } from '../hooks/usePublicStores';
import { trackFollowActivity } from '../lib/businessFollows';

export default function NearbyBusinessDiscovery({ city, state, stores, owner, item, source }: {
  city: string; state: string; stores: PublicStore[]; owner?: string; item: string; source: 'event' | 'promotion' | 'announcement';
}) {
  const area = communityLocation(city, state);
  if (!area) return null;
  const nearby = stores.filter(store =>
    store.storePath && store.businessOwnerId !== owner &&
    communityLocation(store.directory?.city, store.directory?.state)?.key === area.key,
  ).slice(0, 3);
  return <section className="space-y-3 border-t border-slate-200 pt-4">
    <h2 className="text-lg font-semibold">Explore more in {area.city}</h2>
    {nearby.length > 0 && <ul className="grid gap-2 sm:grid-cols-3">
      {nearby.map(store => <li key={store.slug} className="rounded-lg border bg-white p-3">
        <Link className="font-semibold underline" to={store.storePath!}
          onClick={() => trackFollowActivity('discovery', { store: store.slug, item, source })}>{store.name}</Link>
        {store.directory?.category && <p className="text-sm text-slate-600">{store.directory.category}</p>}
      </li>)}
    </ul>}
    <div className="flex flex-wrap gap-4">
      <Link className="bz-text-link" to={'/stores?' + new URLSearchParams({ city: area.city, state: area.state, scope: 'local' })}>Browse local businesses</Link>
      <Link className="bz-text-link" to={'/events?' + new URLSearchParams({ city: area.city, state: area.state })}>See upcoming events</Link>
    </div>
  </section>;
}
