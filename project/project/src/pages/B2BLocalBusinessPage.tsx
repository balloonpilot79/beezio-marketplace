import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ActivityShareButton from '../components/ActivityShareButton';
import PublicLayout from '../components/layout/PublicLayout';

type PublicBusiness = {
  id: string; name: string; town: string; state: string; phone: string; category: string;
  address: string; verifiedAgent: boolean; quote: boolean; website: string; booking: string; photos: string[]; storePath: string;
  roster: {name: string; phone: string; website: string}[];
};

export default function B2BLocalBusinessPage() {
  const { id } = useParams();
  const [result, setResult] = useState<{ id: string; business?: PublicBusiness; unavailable?: boolean }>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void fetch('/.netlify/functions/business-billing-town?id=' + encodeURIComponent(id), { signal: controller.signal })
      .then(async res => {
        if (!res.ok) throw new Error();
        const { business } = await res.json();
        if (!controller.signal.aborted) setResult({ id, business });
      }).catch(() => { if (!controller.signal.aborted) setResult({ id, unavailable: true }); });
    return () => controller.abort();
  }, [id]);
  const b = result?.id === id ? result?.business : undefined;
  return <PublicLayout contentClassName="max-w-3xl">
    {b ? <article className="space-y-4">
      <p className="bz-eyebrow">{b.town}, {b.state}</p>
      <h1 className="text-3xl font-bold">{b.name}</h1>
      {b.verifiedAgent && <p className="font-semibold text-green-800">Verified real estate professional</p>}
      {b.category && <p>{b.category}</p>}
      {b.address && <p>{b.address}</p>}
       {b.photos.length>0 && <section aria-label="Business photo gallery" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {b.photos.map((photo,index)=><img key={index} className="aspect-square w-full rounded-lg object-cover" src={photo} loading="lazy" alt={`${b.name} photo ${index+1}`} />)}
      </section>}
      <div className="flex flex-wrap gap-3">
        {b.phone && <a className="bz-button bz-button-outline" href={'tel:' + b.phone.replace(/[^+\d]/g, '')}>{b.quote ? 'Call to request a quote' : 'Call business'}</a>}
        {b.website && <a className="bz-button bz-button-outline" href={b.website} rel="noreferrer" target="_blank">Website</a>}
        {b.booking && <a className="bz-button bz-button-gold" href={b.booking} rel="noreferrer" target="_blank">Book or request a quote</a>}
        {b.storePath && <Link className="bz-button bz-button-gold" to={b.storePath}>Visit storefront</Link>}
      </div>
      <ActivityShareButton path={'/local-business/'+b.id} title={b.name} />
      {b.roster.length>0 && <section aria-labelledby="b2b-office-roster">
        <h2 id="b2b-office-roster" className="text-xl font-bold">Our agents</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">{b.roster.map((agent,index)=><li key={index} className="rounded-lg border p-3">
          <strong>{agent.name}</strong>
          {agent.phone && <a className="ml-2 underline" href={'tel:'+agent.phone}>Call</a>}
          {agent.website && <a className="ml-2 underline" href={agent.website} rel="noreferrer" target="_blank">Website</a>}
        </li>)}</ul>
      </section>}
      <Link className="bz-text-link" to={'/stores?'  + new URLSearchParams({ city: b.town, state: b.state, scope: 'local' })}>Back to the local directory</Link>
    </article> : <p role="status">{result?.id === id && result?.unavailable ? 'This business profile is not available.' : 'Loading business profile…'}</p>}
  </PublicLayout>;
}
