import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import { type DirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import MainStreetArt from './MainStreetArt';
import { townCardPhoto } from '../utils/townCardPhoto';
import './giveawayDiscovery.css';
import LocalBusinessShare from './LocalBusinessShare';

export default function TownLocalBusinesses({ location, stores, exclude = [], limit = 4, pathFor, photosOnly = false, category }: {
  location: DirectoryLocation; stores: PublicStore[]; exclude?: readonly string[]; limit?: number;
  photosOnly?: boolean; category?: string;
  pathFor?: (path: string) => string;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const photosFor = (store: PublicStore) => [store.cover, ...(store.gallery || []), store.image];
  const rows = townHomepageBusinesses(stores, location)
    .filter(store => store.storePath && !exclude.includes(store.slug) && (!category || store.directory?.category === category))
    .map(store => ({store, photo: townCardPhoto(...photosFor(store).filter(src => src && !failed.has(src)))}))
    .filter(row => !photosOnly || Boolean(row.photo))
    .sort((a, b) => Number(Boolean(b.photo)) - Number(Boolean(a.photo)))
    .slice(0, limit);
  if (!rows.length) return photosOnly ? <p className="town-main-street-note">{category === 'restaurants' ? 'Discover local restaurants in the directory.' : 'Discover more local businesses in the directory.'} <Link className="bz-text-link" to={withDirectoryLocation(category === 'restaurants' ? '/stores?scope=local&directoryCategory=restaurants' : '/stores?scope=local', location)}>Browse {category === 'restaurants' ? 'restaurants' : 'local stores'}</Link>.</p> : null;
  const scope = pathFor || ((path: string) => withDirectoryLocation(path, location));
  return <div className="main-street-grid" aria-label="Local storefronts">
    {rows.map(({ store, photo }) => {
      const path = scope(store.storePath);
      const category = store.directory?.category;
      const market=location.city.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+location.state.toLowerCase();

      return <article key={store.slug} className="main-street-card" data-photo={photo ? 'yes' : undefined}>
        <Link to={path}>
          {photo ? <img src={photo} alt="" width="480" height="270" loading="lazy" decoding="async"
            onError={() => setFailed(previous => new Set(previous).add(photo))} />
            : <MainStreetArt category={category} />}
          <span className="main-street-copy"><strong>{store.name}</strong><small>{category || 'Local business'}</small><small className="main-street-fulfillment">{location.city}, {location.state}</small>
            <span className="bz-text-link">{category === 'restaurants' ? 'Visit restaurant' : 'Visit store'}</span></span>
        </Link><div className="px-3 pb-3"><LocalBusinessShare target={{title:store.name,url:"https://beezio.co"+store.storePath,market,store:store.slug,photo}}/></div>
      </article>;
    })}
  </div>;
}
