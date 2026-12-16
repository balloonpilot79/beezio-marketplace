import { Link } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import { type DirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import { townCardPhoto } from '../utils/townCardPhoto';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';

export default function TownLocalBusinesses({ location, stores, exclude = [], limit = 4, pathFor }: {
  location: DirectoryLocation; stores: PublicStore[]; exclude?: readonly string[]; limit?: number;
  pathFor?: (path: string) => string;
}) {
  const rows = townHomepageBusinesses(stores, location).filter(store => !exclude.includes(store.slug));
  const photosFor = (store: PublicStore) => [store.cover, ...(store.gallery || []), store.image];
  rows.sort((a, b) => Number(Boolean(townCardPhoto(...photosFor(b)))) - Number(Boolean(townCardPhoto(...photosFor(a)))));
  const scope = pathFor || ((path: string) => withDirectoryLocation(path, location));
  return <div className="unified-town-grid orlando-post-grid" aria-label="Local storefronts">
    {rows.slice(0, limit).map(store => {
      if (!store.storePath) return null;
      const path = scope(store.storePath);
      return <PhotoFirstTownEntry key={store.slug} photos={photosFor(store)} fallback={
        <Link className="bz-text-link inline-flex min-h-11 items-center" to={path}>{store.name} ↗</Link>
      }>{(photo, onError) => <article className="feed-post business-post" data-photo="yes">
        <img src={photo} alt="" width="480" height="270" loading="lazy" decoding="async" onError={onError}
          style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover' }} />
        <div className="post-copy"><h3>{store.name}</h3><p>{store.directory?.category || location.city}</p></div>
        <div className="post-actions"><Link className="bz-text-link button outline" to={path}>View storefront</Link></div>
      </article>}</PhotoFirstTownEntry>;
    })}
  </div>;
}
