import ActivityShareButton from './ActivityShareButton';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { townCardPhoto } from '../utils/townCardPhoto';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

type LocalBusiness = { id: string; name: string; businessType: string; category: string; badge: string };
type Placement = { id: string; title: string; href: string; image: string; label: string; expiresAt: string; business: string };
type PublicTownBilling = { businesses: LocalBusiness[]; placements: Placement[] };
const allowedPaths = /^\/(product|vehicles|real-estate|local-business)\/[a-f0-9-]{36}$/i;

export default function B2BTownPlacements({ location, show = 'placements', businessType }: {
  location: DirectoryLocation; show?: 'placements'|'businesses'|'both'; businessType?: string;
}) {
  const { city, state } = location;
  const key = city + ',' + state;
  const [failedPhotos,setFailedPhotos] = useState<Set<string>>(() => new Set());
  const [result, setResult] = useState<{ key: string; data: PublicTownBilling }>();
  useEffect(() => {
    if (import.meta.env.VITE_BEEZIO_B2B_DEPLOY_ENABLED !== 'true' || !city || !state) return;
    const controller = new AbortController();
    void fetch('/.netlify/functions/business-billing-town?' + new URLSearchParams({ city, state }), { signal: controller.signal })
      .then(async res => {
        if (!res.ok) return;
        const data = await res.json();
        if (!controller.signal.aborted && Array.isArray(data.businesses) && Array.isArray(data.placements)) setResult({ key, data });
      }).catch(() => { /* Existing town content must render during billing outages. */ });
    return () => controller.abort();
  }, [city, state, key]);
  const current = result?.key === key ? result.data : undefined;
  if (!current) return null;
  const active = current.placements.filter(p => allowedPaths.test(p.href) && Date.parse(p.expiresAt) > Date.now() && townCardPhoto(p.image) && !failedPhotos.has(p.image)).slice(0,4);
  const businesses = current.businesses.filter(b => !businessType || b.businessType === businessType).slice(0,12);
  return <>
    {show !== 'businesses' && active.length > 0 && <section className="hm-shop" aria-label={`Sponsored picks in ${city}`}>
      <h2 className="mb-2 text-xl font-bold">Sponsored picks in {city}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {active.map(p => <li key={p.id} className="rounded-lg border bg-white p-3">
          <img src={p.image} alt="" loading="lazy" className="mb-2 aspect-video w-full rounded object-cover" onError={() => setFailedPhotos(previous => new Set(previous).add(p.image))} />
          <p className="text-xs font-semibold text-slate-600">{p.label}</p>
          <Link className="font-semibold underline" to={withDirectoryLocation(p.href, location)}>{p.title}</Link>
          <p className="text-sm">{p.business}</p>
          <ActivityShareButton path={withDirectoryLocation(p.href, location)} title={p.title} />
        </li>)}
      </ul>
    </section>}
    {show !== 'placements' && businesses.length > 0 && <section className="my-5 space-y-3" aria-label={`New business profiles in ${city}`}>
      <h2 className="text-xl font-bold">Business profiles in {city}</h2>
      <ul className="grid gap-2 sm:grid-cols-3">
        {businesses.map(b => <li key={b.id} className="rounded-lg border bg-white p-3">
          {b.badge && <p className="text-xs font-semibold text-amber-900">{b.badge}</p>}
          <Link className="font-semibold underline" to={'/local-business/' + encodeURIComponent(b.id)}>{b.name}</Link>
          {b.category && <p className="text-sm text-slate-600">{b.category}</p>}
          <ActivityShareButton path={'/local-business/' + encodeURIComponent(b.id)} title={b.name} />
        </li>)}
      </ul>
    </section>}
  </>;
}
