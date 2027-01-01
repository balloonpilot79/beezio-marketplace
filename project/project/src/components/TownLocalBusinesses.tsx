import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicStore } from '../hooks/usePublicStores';
import { type DirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import MainStreetArt from './MainStreetArt';
import { townCardPhoto } from '../utils/townCardPhoto';
import './giveawayDiscovery.css';
import LocalBusinessShare from './LocalBusinessShare';
import { directoryCategories } from '../../shared/directoryPilot';
import { identitiesInTown, removeKnownBusinesses, validateTownHighlights, townListingPath, type MapBusiness } from '../utils/openStreetMapDirectory';

export default function TownLocalBusinesses({ location, stores, exclude = [], limit = 4, pathFor, photosOnly = false, category, directoryHighlights, claimedStorePaths, directoryPath }: {
  location: DirectoryLocation; stores: PublicStore[]; exclude?: readonly string[]; limit?: number;
  photosOnly?: boolean; category?: string;
  pathFor?: (path: string) => string;
  directoryHighlights?: readonly MapBusiness[];
  claimedStorePaths?: ReadonlyMap<string,string|null>;
  directoryPath?: string;
}) {
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const photosFor = (store: PublicStore) => [store.cover, ...(store.gallery || []), store.image];
  const showDirectory = directoryHighlights !== undefined && Boolean(directoryPath);
  const rows = townHomepageBusinesses(stores, location)
    .filter(store => store.storePath && !exclude.includes(store.slug) && (!category || store.directory?.category?.toLowerCase() === category ||
      (showDirectory && category === 'retail' && store.directory?.category?.toLowerCase() !== 'restaurants')))
    .map(store => ({store, photo: townCardPhoto(...photosFor(store).filter(src => src && !failed.has(src)))}))
    .filter(row => showDirectory || !photosOnly || Boolean(row.photo))
    .sort((a, b) => Number(Boolean(b.photo)) - Number(Boolean(a.photo)))
    .slice(0, limit);
  const imported = showDirectory ? validateTownHighlights(directoryHighlights || [],location.city,location.state) : [];
  const known = [...identitiesInTown(stores,location.city,location.state), ...imported
    .filter(row => claimedStorePaths?.has(row.id)).map(row => ({name:row.name,address:row.address?.line1,phone:row.phone}))];
  // A cafe tagged both shop and restaurant belongs in dining once, not two cards.
  const sortedImported = [...imported].sort((a,b) => Number(b.category === 'restaurants') - Number(a.category === 'restaurants'));
  const unclaimed = removeKnownBusinesses(sortedImported.filter(row => !claimedStorePaths?.has(row.id)),known)
    .filter(row => row.category === category).slice(0,Math.max(0,limit-rows.length));
  const browsePath = showDirectory ? directoryPath+'?view=directory&category='+encodeURIComponent(category || 'retail')+'#businesses'
    : withDirectoryLocation(category === 'restaurants' ? '/stores?scope=local&directoryCategory=restaurants' : '/stores?scope=local', location);
  if (!rows.length && !unclaimed.length) return photosOnly ? <p className="town-main-street-note">{category === 'restaurants' ? 'Discover local restaurants in the directory.' : 'Discover more local businesses in the directory.'} <Link className="bz-text-link" to={browsePath}>Browse {category === 'restaurants' ? 'restaurants' : 'local stores'}</Link>.</p> : null;
  const scope = pathFor || ((path: string) => withDirectoryLocation(path, location));
  return <><div className="main-street-grid" aria-label={showDirectory ? "Local businesses and directory listings" : "Local storefronts"}>
    {rows.map(({ store, photo }) => {
      const path = scope(store.storePath);
      const category = store.directory?.category;
      const market=location.city.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+location.state.toLowerCase();

      return <article key={store.slug} className="main-street-card" data-photo={photo ? 'yes' : undefined}>
        <Link to={path}>
          {photo ? <img src={photo} alt="" width="480" height="270" loading="lazy" decoding="async"
            onError={() => setFailed(previous => new Set(previous).add(photo))} />
            : showDirectory ? null : <MainStreetArt category={category} />}
          <span className="main-street-copy"><strong>{store.name}</strong><small>{category || 'Local business'}</small><small className="main-street-fulfillment">{location.city}, {location.state}</small>
            <span className="bz-text-link">{category === 'restaurants' ? 'Visit restaurant' : 'Visit store'}</span></span>
        </Link><div className="px-3 pb-3"><LocalBusinessShare target={{title:store.name,url:"https://beezio.co"+store.storePath,market,store:store.slug,photo}}/></div>
      </article>;
    })}
    {unclaimed.map(business => <article key={business.id} className="main-street-card" data-town-directory-listing>
      <Link to={townListingPath(directoryPath!,business)}>
        <span className="main-street-copy"><strong>{business.name}</strong>
          <small>Directory listing · {directoryCategories[business.category]}</small>
          {business.address?.line1 && <small>{business.address.line1}</small>}
          <small className="main-street-fulfillment">{location.city}, {location.state}</small>
          <span className="bz-text-link">View business details →</span>
        </span>
      </Link>
    </article>)}
  </div>{unclaimed.length > 0 && <p className="town-main-street-note">Directory data © <a className="bz-text-link" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Directory listings are not Beezio storefronts.</p>}</>;
}
