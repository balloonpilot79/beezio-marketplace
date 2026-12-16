import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import { type DirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import { townCardPhoto } from '../utils/townCardPhoto';

export default function TownLocalBusinesses({ location, stores, exclude = [], limit = 4, pathFor }: {
  location: DirectoryLocation; stores: PublicStore[]; exclude?: readonly string[]; limit?: number;
  pathFor?: (path: string) => string;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const photosFor = (store: PublicStore) => [store.cover, ...(store.gallery || []), store.image];
  const rows = townHomepageBusinesses(stores, location)
    .filter(store => store.storePath && !exclude.includes(store.slug))
    .map(store => ({store, photo: townCardPhoto(...photosFor(store).filter(src => src && !failed.has(src)))}))
    .sort((a, b) => Number(Boolean(b.photo)) - Number(Boolean(a.photo)))
    .slice(0, limit);
  if (!rows.length) return null;
  const scope = pathFor || ((path: string) => withDirectoryLocation(path, location));
  const photographed = rows.filter(row => row.photo);
  const unpictured = rows.filter(row => !row.photo);
  return <div aria-label="Local storefronts">
    {photographed.length > 0 && <div className="unified-town-grid orlando-post-grid">
      {photographed.map(({store,photo}) => {
        const path = scope(store.storePath);
        return <article key={store.slug} className="feed-post business-post" data-photo="yes">
          <Link to={path} aria-label={`Visit ${store.name}`}><img src={photo} alt="" width="480" height="270" loading="lazy" decoding="async"
            onError={() => photo && setFailed(previous => new Set([...previous, photo]))}
            style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover' }} /></Link>
          <div className="post-copy"><h3>{store.name}</h3><p>{store.directory?.category || location.city}</p></div>
          <div className="post-actions"><Link className="bz-text-link button outline" to={path}>View storefront</Link></div>
        </article>;
      })}
    </div>}
    {unpictured.length > 0 && <div className={`flex flex-wrap items-start gap-2 ${photographed.length ? 'mt-2' : ''}`}>
      {unpictured.map(({store}) => <Link key={store.slug} className="bz-text-link inline-flex min-h-11 max-w-full items-center rounded-md border border-amber-200 bg-amber-50 px-3 py-1" to={scope(store.storePath)}>
        {store.name} ↗
      </Link>)}
    </div>}
  </div>;
}
