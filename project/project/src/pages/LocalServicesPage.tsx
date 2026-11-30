import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { resolveProductImageFromList } from '../utils/imageHelpers';

type Service = { id: string; title: string; price: number; images: string[]; zip_codes: string[] };

export default function LocalServicesPage() {
  const [input, setInput] = useState('');
  const [zip, setZip] = useState('');
  const [services, setServices] = useState<Service[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Book Local Services | Beezio';
    return () => { document.title = previousTitle; };
  }, []);
  useEffect(() => {
    let active = true;
    setServices(null);
    setError(false);
    void supabase.rpc('browse_local_services', { p_zip: zip }).then(result => {
      if (!active) return;
      setError(Boolean(result.error));
      setServices(result.data);
    });
    return () => { active = false; };
  }, [zip]);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-bold">Book local services</h1>
      <form className="my-5 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        setZip(input.trim());
      }}>
        <label className="grid gap-1 text-sm font-semibold">Service ZIP code
          <input className="min-h-11 rounded-lg border px-3" inputMode="numeric" maxLength={5}
            pattern="[0-9]{5}" value={input} onChange={event => setInput(event.target.value)} placeholder="52501" />
        </label>
        <button className="min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white">Find services</button>
      </form>
      {error ? <p role="alert">Services are temporarily unavailable.</p> :
        services === null ? <p role="status">Loading services…</p> :
          !services.length ? <p>{zip ? 'No online bookings for this ZIP code yet.' : 'No online service bookings yet.'} <Link className="underline" to="/stores">Browse the business directory</Link>.</p> :
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {services.map(service => {
                const image = resolveProductImageFromList(service.images);
                return <li key={service.id} className="overflow-hidden rounded-xl border bg-white">
                  <Link className="block focus-visible:outline focus-visible:outline-2" to={'/product/' + service.id}>
                    {image && <img className="h-44 w-full object-cover" src={image} alt="" loading="lazy" />}
                    <div className="space-y-2 p-4">
                      <h2 className="font-semibold">{service.title}</h2>
                      <p>{formatMoneyDisplay(service.price)} before applicable tax</p>
                      <p className="font-semibold underline">View service and book</p>
                    </div>
                  </Link>
                </li>;
              })}
            </ul>}
    </main>
  );
}
