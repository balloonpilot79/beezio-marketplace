import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import LocalBusinessShare from './LocalBusinessShare';
import type { PublicStore } from '../hooks/usePublicStores';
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
  reviewedThrough: Date.parse('2027-01-14T00:00:00-06:00'),
}];
const cityKey = (value: string | undefined) => (value || '').trim().toLowerCase();
export type EditorialSpotlight = typeof editorialSpotlights[number] & { store: PublicStore; path: string };

// Beezio editorial coverage, not a paid placement or a membership grant.
// Always confirm against the current public storefront; removed/unlisted
// businesses, withdrawn photos, and overdue features disappear automatically.
export function selectEditorialSpotlight(location: DirectoryLocation, stores: PublicStore[], now = Date.now()): EditorialSpotlight | null {
  const entry = editorialSpotlights.find(item => item.city === cityKey(location.city) && item.state === location.state && now < item.reviewedThrough);
  if (!entry) return null;
  const path = '/store/' + entry.slug;
  const store = stores.find(row => row.slug === entry.slug && row.storePath === path &&
    row.businessOwnerId === entry.owner && !row.directoryOnly && row.directory?.enabled === true &&
    cityKey(row.directory.city) === entry.city && row.directory.state === entry.state &&
    [row.cover, ...(row.gallery || [])].includes(entry.photo));
  return store ? { ...entry, store, path } : null;
}

export function useTownEditorialSpotlight(location: DirectoryLocation, stores: PublicStore[], now: number) {
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const candidate = selectEditorialSpotlight(location, stores, now);
  return {
    spotlight: candidate && !broken.has(candidate.photo) ? candidate : null,
    onPhotoError: (photo: string) => setBroken(previous => new Set(previous).add(photo)),
  };
}

export default function TownEditorialSpotlight({ spotlight, location, onPhotoError, pathFor }: {
  spotlight: EditorialSpotlight; location: DirectoryLocation; onPhotoError: (photo: string) => void;
  pathFor?: (path: string) => string;
}) {
  const id = useId();
  const path = pathFor ? pathFor(spotlight.path) : withDirectoryLocation(spotlight.path, location);
  const { store } = spotlight;
  return <section aria-labelledby={id} className="min-w-0 rounded-xl border border-amber-200 bg-amber-50 p-3">
    <div className="hm-section-heading"><h2 id={id}>Meet a local business</h2></div>
    <article className="grid gap-3 overflow-hidden rounded-lg bg-white sm:grid-cols-2">
      <Link to={path} aria-label={'Visit ' + store.name}>
        <img className="block aspect-video w-full object-cover sm:h-full sm:aspect-auto" src={spotlight.photo}
          alt={spotlight.photoAlt} width="960" height="540" loading="lazy" decoding="async" onError={() => onPhotoError(spotlight.photo)} />
      </Link>
      <div className="min-w-0 p-3">
        <p className="text-xs font-semibold text-slate-600">Beezio editorial spotlight · Not a paid placement</p>
        <h3 className="mt-1 text-xl font-bold text-slate-900"><Link to={path}>{store.name}</Link></h3>
        <p className="mt-1 text-sm text-slate-700">{store.directory?.publicAddress} · {location.city}, {location.state}</p>
        <p className="mt-2 text-sm text-slate-700">{spotlight.notes}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Link className="bz-text-link inline-flex min-h-11 items-center" to={path}>Explore the storefront &amp; menu</Link>
          <LocalBusinessShare ariaLabel={'Share ' + store.name} target={{ title: store.name, url: 'https://beezio.co' + spotlight.path, store: spotlight.slug, market: spotlight.city + '-' + spotlight.state.toLowerCase(), photo: spotlight.sharePhoto }} />
        </div>
      </div>
    </article>
  </section>;
}
