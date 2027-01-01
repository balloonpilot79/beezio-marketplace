import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import './townShowcase.css';
import LocalBusinessShare from './LocalBusinessShare';
import { usePublicStores, type PublicStore } from '../hooks/usePublicStores';
import { type DirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';

const base = 'https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/showcase-20261230/';
const editorialSpotlights = [{
  city: 'ottumwa',
  state: 'IA',
  slug: 'christiansicecream',
  owner: '98de4a11-f43d-4af9-9bf8-5b38f13c5e67',
  photo: base + 'sundae.jpg',
  sharePhoto: base + 'sundae-share.jpg',
  photoAlt: "A Millionaire Sundae from Christian’s Ice Cream's own photo gallery",
  notes: 'Home of the BLITZ, shakes, malts and sundaes. Serving Blue Bunny ice cream. Check holiday hours and availability before visiting.',
  reviewedName: "Christian's Ice Cream",
  reviewedAddress: '1314 Albia Rd',
  reviewedThrough: Date.parse('2027-01-14T00:00:00-06:00'),
}];
const cityKey = (value: string | undefined) => (value || '').trim().toLowerCase();
export type EditorialSpotlight = typeof editorialSpotlights[number] & { store: PublicStore; path: string; pending?: boolean };

// Beezio editorial coverage, not a paid placement or a membership grant.
// Always confirm against the current public storefront; removed/unlisted
// businesses, withdrawn photos, and overdue features disappear automatically.
export function selectEditorialSpotlight(location: DirectoryLocation, stores: PublicStore[], now = Date.now()): EditorialSpotlight | null {
  const entry = editorialSpotlights.find(item => item.city === cityKey(location.city) && item.state === location.state && now < item.reviewedThrough);
  if (!entry) return null;
  const path = '/store/' + entry.slug;
  const store = stores.find(row => row.slug === entry.slug && row.storePath === path &&
    row.businessOwnerId === entry.owner && row.directory?.enabled === true &&
    cityKey(row.directory.city) === entry.city && row.directory.state === entry.state &&
    [row.cover, ...(row.gallery || [])].includes(entry.photo));
  return store ? { ...entry, store, path } : null;
}

// Only during a request (or temporary read failure), show the owner-approved
// reviewed editorial snapshot. A successful directory response is authoritative:
// missing/unlisted businesses or withdrawn photos immediately suppress it.
export function selectEditorialFirstPaint(location: DirectoryLocation, stores: PublicStore[], now: number, pending: boolean): EditorialSpotlight | null {
  const confirmed = selectEditorialSpotlight(location, stores, now);
  if (confirmed || !pending) return confirmed;
  const entry = editorialSpotlights.find(item => item.city === cityKey(location.city) && item.state === location.state && now < item.reviewedThrough);
  if (!entry || stores.some(row => row.slug === entry.slug || row.businessOwnerId === entry.owner)) return null;
  const path = '/store/' + entry.slug;
  return { ...entry, path, pending:true, store:{slug:entry.slug,storePath:path,name:entry.reviewedName,businessOwnerId:entry.owner,image:entry.photo,
    cover:entry.photo,directory:{enabled:true,city:location.city,state:location.state,category:'Ice cream',phone:'16412262804',publicAddress:entry.reviewedAddress}} };
}

export function useTownEditorialSpotlight(location: DirectoryLocation, stores: PublicStore[], now: number, pending = false) {
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const candidate = selectEditorialFirstPaint(location, stores, now, pending);
  return {
    spotlight: candidate && !broken.has(candidate.photo) ? candidate : null,
    onPhotoError: (photo: string) => setBroken(previous => new Set(previous).add(photo)),
  };
}

export default function TownEditorialSpotlight({ spotlight, location, onPhotoError, pathFor, national = false }: {
  spotlight: EditorialSpotlight; location: DirectoryLocation; onPhotoError: (photo: string) => void;
  pathFor?: (path: string) => string; national?: boolean;
}) {
  const id = useId();
  const path = pathFor ? pathFor(spotlight.path) : withDirectoryLocation(spotlight.path, location);
  const { store } = spotlight;
  return <section aria-labelledby={id} className="town-editorial-spotlight">
    <div className="town-editorial-spotlight-heading"><h2 id={id}>{national ? 'Meet a Main Street business in Ottumwa, IA' : 'Meet a local business'}</h2></div>
    <article className="town-editorial-spotlight-card">
      <Link to={path} aria-label={'Visit ' + store.name}>
        <img className="town-editorial-spotlight-photo" src={spotlight.photo}
          alt={spotlight.photoAlt} width="960" height="1200" loading="eager" decoding="async" onError={() => onPhotoError(spotlight.photo)} />
      </Link>
      <div className="town-editorial-spotlight-copy">
        <p className="town-editorial-spotlight-label">Beezio editorial spotlight · Not a paid placement{spotlight.pending ? ' · Reviewed business profile' : ''}</p>
        <h3 className="town-editorial-spotlight-title"><Link to={path}>{store.name}</Link></h3>
        <p className="town-editorial-spotlight-detail">{[store.directory?.publicAddress, location.city + ', ' + location.state].filter(Boolean).join(' · ')}</p>
        <p className="town-editorial-spotlight-detail">{spotlight.notes}</p>
        <div className="town-editorial-spotlight-actions">
          <Link className="bz-text-link town-editorial-spotlight-link" to={path}>Explore the storefront &amp; menu</Link>
          <LocalBusinessShare showEngagement={!spotlight.pending} ariaLabel={'Share ' + store.name} target={{ title: store.name, url: 'https://beezio.co' + spotlight.path, store: spotlight.slug, market: spotlight.city + '-' + spotlight.state.toLowerCase(), photo: spotlight.sharePhoto }} />
        </div>
      </div>
    </article>
  </section>;
}

// Only mounted on the location-neutral landing page, not on other-town editions.
export function NationalEditorialSpotlight({waitForLocation = false}: {waitForLocation?:boolean} = {}) {
  const location = {city:'Ottumwa',state:'IA',zip:'52501'};
  const [now,setNow] = useState(Date.now);
  const {stores,loading,error} = usePublicStores(!waitForLocation && now<editorialSpotlights[0].reviewedThrough);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30_000);return ()=>window.clearInterval(timer);},[]);
  const {spotlight,onPhotoError} = useTownEditorialSpotlight(location,stores,now,waitForLocation||loading||error);
  return spotlight ? <TownEditorialSpotlight location={location} spotlight={spotlight} national onPhotoError={onPhotoError}/> : null;
}
