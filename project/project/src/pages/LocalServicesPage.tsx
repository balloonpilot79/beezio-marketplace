import LocalTaggedDeals from '../components/LocalTaggedDeals';
import { formatRestaurantWindow } from '../../shared/restaurantWindow';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { readDirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';
import { resolveProductImageFromList } from '../utils/imageHelpers';

type Service = { id: string; title: string; price: number; images: string[]; zip_codes: string[]; starts_at?: string; ends_at?: string; remaining?: number };

export default function LocalServicesPage({ restaurant = false }: { restaurant?: boolean }) {
  const [params, setParams] = useSearchParams();
  const town = readDirectoryLocation(params);
  const initialZip = params.get('zip') || '';
  const zip = /^\d{5}$/.test(initialZip) ? initialZip : '';
  const [input, setInput] = useState(zip);
  useEffect(() => setInput(zip), [zip]);
  const [services, setServices] = useState<Service[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = restaurant ? 'Restaurant Specials | Beezio' : 'Book Local Services | Beezio';
    return () => { document.title = previousTitle; };
  }, [restaurant]);
  useEffect(() => {
    let active = true;
    setServices(null);
    setError(false);
    if (!zip) { setServices([]); return; }
    void supabase.rpc(restaurant ? 'browse_restaurant_specials' : 'browse_local_services', { p_zip: zip }).then(result => {
      if (!active) return;
      setError(Boolean(result.error));
      setServices(result.data);
    });
    return () => { active = false; };
  }, [zip, restaurant]);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-3xl font-bold">{restaurant ? 'Restaurant specials' : 'Book local services'}{town?.city ? ' in ' + town.city : ''}</h1>
      <Link className="mt-2 inline-block font-semibold underline" to={withDirectoryLocation(restaurant ? '/stores?group=services' : '/restaurant-specials', town)}>{restaurant ? 'Browse local services' : 'Browse restaurant specials'}</Link>
      <form className="my-5 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        const next = new URLSearchParams(params);
        if (input) next.set('zip', input); else next.delete('zip');
        if (input !== zip) { next.delete('city'); next.delete('state'); }
        setParams(next);
      }}>
        <label className="grid gap-1 text-sm font-semibold">{restaurant ? 'Restaurant ZIP code' : 'Service ZIP code'}
          <input className="min-h-11 rounded-lg border px-3" inputMode="numeric" maxLength={5}
            pattern="[0-9]{5}" value={input} onChange={event => setInput(event.target.value)} placeholder="52501" />
        </label>
        <button className="min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white">{restaurant ? 'Find specials' : 'Find services'}</button>
      </form>
      {town?.city && <LocalTaggedDeals location={town} tag={restaurant ? 'restaurants' : 'services'} excludeProductIds={services?.map(item => item.id)} />}
      {error ? <p role="alert">Services are temporarily unavailable.</p> :
        services === null ? <p role="status">Loading services…</p> :
          !services.length ? <p>{restaurant ? zip ? 'No restaurant specials available here yet.' : 'Enter a ZIP code to find restaurant specials.' : zip ? 'No online bookings for this ZIP code yet.' : 'No online service bookings yet.'} <Link className="underline" to={withDirectoryLocation("/stores", town)}>Browse the business directory</Link>.</p> :
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {services.map(service => {
                const image = resolveProductImageFromList(service.images);
                return <li key={service.id} className="overflow-hidden rounded-xl border bg-white">
                  <Link className="block focus-visible:outline focus-visible:outline-2" to={withDirectoryLocation('/product/' + service.id, town)}>
                    {image && <img className="h-44 w-full object-cover" src={image} alt="" loading="lazy" />}
                    <div className="space-y-2 p-4">
                      <h2 className="font-semibold">{service.title}</h2>
                      <p>{formatMoneyDisplay(service.price)} before applicable tax</p>
                      {service.starts_at && service.ends_at && <p>{formatRestaurantWindow(service.starts_at, service.ends_at)}</p>}
                      {restaurant && typeof service.remaining === 'number' && <p>{service.remaining} meals available</p>}
                      <p className="font-semibold underline">{restaurant ? 'View and order special' : 'View service and book'}</p>
                    </div>
                  </Link>
                </li>;
              })}
            </ul>}
    </main>
  );
}
