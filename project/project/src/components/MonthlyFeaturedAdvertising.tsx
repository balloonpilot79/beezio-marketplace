import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { advertisingMoney } from '../lib/businessAdvertising';

const endpoint = '/.netlify/functions/recurring-ad-checkout';
const input = 'block w-full rounded border px-3 py-2';

export default function MonthlyFeaturedAdvertising() {
  const [params] = useSearchParams();
  const [price, setPrice] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const request = new AbortController();
    fetch(endpoint, {signal:request.signal}).then(response => response.json()).then((config) => {
      if (!request.signal.aborted && config.available && config.monthly_cents > 0) setPrice(config.monthly_cents);
    }).catch(() => {});
    return () => request.abort();
  }, []);

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const form = Object.fromEntries(new FormData(event.currentTarget));
      const {data:{session}} = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Sign in to subscribe.');
      const ref = params.get('ref') || localStorage.getItem('bz_ref') || localStorage.getItem('affiliate_referral') ||
        document.cookie.split('; ').find(part => part.startsWith('bz_ref='))?.slice(7);
      const result = await fetch(endpoint,{
        method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({...form,ref,price}),
      });
      const checkout = await result.json();
      if (!result.ok) throw new Error(checkout.error || 'Unable to start PayPal checkout.');
      const url = new URL(checkout.approval_url);
      if (url.origin !== 'https://www.paypal.com') throw new Error('Invalid PayPal checkout URL.');
      window.location.assign(url.href);
    } catch(error) {
      setMessage(error instanceof Error ? error.message : 'Unable to start PayPal checkout.');
      setBusy(false);
    }
  }

  if (!price) return null;
  return <section className="space-y-3 rounded-lg border border-amber-300 p-4">
    <h2 className="text-xl font-semibold">Monthly featured business advertising</h2>
    <p className="font-semibold">{advertisingMoney(price)} per month</p>
    <p>Show your business in Featured Businesses for your selected town. Renews monthly through PayPal. Manage or cancel future renewals in PayPal Automatic Payments.</p>
    {params.get('monthlyAd') === 'returned' && <p role="status">Your placement appears after PayPal confirms the payment.</p>}
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={subscribe}>
      <label>Business name<input className={input} required name="title" maxLength={150} /></label>
      <label>Town or city<input className={input} required name="city" maxLength={100} defaultValue={params.get('city') || ''} /></label>
      <label>State abbreviation<input className={input} required name="state" maxLength={2} pattern="[A-Za-z]{2}" defaultValue={params.get('state') || ''} /></label>
      <label>ZIP code<input className={input} required name="zip" inputMode="numeric" pattern="[0-9]{5}" /></label>
      <button className="rounded bg-yellow-400 p-3 font-bold disabled:opacity-50" disabled={busy}>Subscribe with PayPal</button>
    </form>
    {message && <p role="alert">{message}</p>}
  </section>;
}
