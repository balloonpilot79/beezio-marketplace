import { useEffect, useState, type ReactNode } from 'react';
import ActivityShareButton from './ActivityShareButton';
import { Link } from 'react-router-dom';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores, type PublicStore } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { isProductPlaceholder } from '../utils/imageHelpers';
import { townCityKey } from '../utils/townHomepageMedia';
import { publicActivityPhoto } from '../utils/localActivity';

export function TownFeaturedShowcase({ location, stores, showEmpty = false, editorialSlot, editorialOwnerId }: { location: DirectoryLocation; stores: PublicStore[]; showEmpty?: boolean; editorialSlot?: ReactNode; editorialOwnerId?: string }) {
  const { rows } = useBusinessActivity('featured', location.state, undefined, true, location.city);
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 3_600_000));
  const [expanded, setExpanded] = useState(false);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Math.floor(Date.now() / 3_600_000)), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const byOwner = new Map(stores.map(store => [store.businessOwnerId, store]));
  const seen = new Set<string>();
  const cards = rows.flatMap(row => {
    const store = byOwner.get(row.owner_user_id);
    const photo = publicActivityPhoto(row.image_url) || store?.cover || store?.image;
    if (row.directory_spotlight_eligible !== true || row.state !== location.state ||
        townCityKey(row.city) !== townCityKey(location.city) || !store?.storePath || !photo ||
        isProductPlaceholder(photo) || broken.has(photo) || seen.has(row.owner_user_id)) return [];
    seen.add(row.owner_user_id);
    return [{ id: row.id, store, path: withDirectoryLocation(store.storePath, location), photo }];
  });
  const showEditorial = Boolean(editorialSlot && !cards.some(card => card.store.businessOwnerId === editorialOwnerId));
  if (!cards.length && showEditorial) return <>{editorialSlot}</>;
  if (!cards.length) return showEmpty ? <section className="town-featured-showcase" aria-label="Featured local businesses"><header><h3>Featured local businesses</h3></header><p className="town-main-street-note">No featured placements are published here yet. <Link className="bz-text-link" to={withDirectoryLocation('/business/promotions', location)}>Feature your business</Link>.</p></section> : null;
  const first = (clock * 3) % cards.length;
  const rotated = [...cards.slice(first), ...cards.slice(0, first)];
  return <>{showEditorial && editorialSlot}<section className="town-featured-showcase" aria-label="Featured local businesses">
    <header><div><h3>Featured local businesses</h3><p>Meet the businesses and neighbors behind Main Street.</p></div>{cards.length > 3 && <button type="button" aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer' : 'See all featured businesses'}</button>}</header>
    <div className={expanded ? 'town-featured-expanded' : 'town-featured-row'}>
      {(expanded ? rotated : rotated.slice(0, 3)).map(({ id, store, path, photo }) => <article key={id}><Link to={path}>
        <span className="main-street-featured-badge">Featured</span><img src={photo} width="192" height="108" loading="lazy" decoding="async" alt=""
          onError={() => setBroken(previous => new Set(previous).add(photo))} />
        <strong>{store.name}</strong><small>{store.directory?.category || 'Local business'}</small><small className="main-street-fulfillment">{location.city}, {location.state}</small><span className="main-street-featured-action">Visit business</span>
      </Link><ActivityShareButton path={store.storePath!} title={store.name} compact /></article>)}
    </div>
  </section></>;
}

export default function TownFeaturedForLocation({ location }: { location: DirectoryLocation }) {
  const { stores } = usePublicStores();
  return <TownFeaturedShowcase location={location} stores={stores} />;
}
