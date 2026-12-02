import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { supabase } from '../lib/supabase';

type NewsletterAction = 'account' | 'subscribe' | 'confirm' | 'unsubscribe' | 'status';
type Preferences = { zip: string; subscribed: boolean };
const inputClass = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
const submitClass = 'bz-button bz-button-gold mt-4';

async function newsletterRequest<T>(action: NewsletterAction, data?: object, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (action === 'account') {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Sign in to manage your newsletter.');
    headers.Authorization = 'Bearer ' + session.access_token;
  }
  const response = await fetch('/.netlify/functions/local-newsletter?' + new URLSearchParams({ action }), {
    method: data ? 'POST' : 'GET', headers, body: data ? JSON.stringify(data) : undefined, signal,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'Newsletter request failed.');
  return payload as T;
}

function GuestNewsletter() {
  const [params] = useSearchParams();
  const [link] = useState(() => {
    const browser = window as Window & { beezioNewsletterAction?: string };
    const token = new URLSearchParams(browser.beezioNewsletterAction || window.location.hash.slice(1));
    return token.has('unsubscribe') ? { action: 'unsubscribe' as const, token: token.get('unsubscribe') }
      : token.has('confirm') ? { action: 'confirm' as const, token: token.get('confirm') } : null;
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [sending, setSending] = useState<boolean>();
  useEffect(() => {
    if (link?.action === 'unsubscribe') return;
    const controller = new AbortController();
    newsletterRequest<{ sending: boolean }>('status', undefined, controller.signal).then(status => {
      if (!controller.signal.aborted) setSending(status.sending);
    }).catch(() => {});
    return () => controller.abort();
  }, [link]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || message) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (link) {
        await newsletterRequest(link.action, { token: link.token });
        delete (window as Window & { beezioNewsletterAction?: string }).beezioNewsletterAction;
        setMessage(link.action === 'unsubscribe' ? 'You’re unsubscribed from the Beezio local newsletter.' : 'You’re subscribed. Look for an email when there’s something new near you.');
      } else {
        await newsletterRequest('subscribe', {
          email: String(form.get('email') || '').trim(),
          zip: String(form.get('zip') || '').trim(),
        });
        setMessage('Check your email for a confirmation link. If you’re already signed up for this ZIP, you’re all set.');
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="mx-auto max-w-lg">
    <h1 className="text-3xl font-bold sm:text-4xl">
      {link?.action === 'unsubscribe' ? 'Unsubscribe from the local newsletter' : link ? 'Confirm your local newsletter' : 'Beezio Local Newsletter'}
    </h1>
    {!link && sending === true && <p className="mt-3 text-slate-600">Get new deals and upcoming events near your ZIP code. We email at most once a day, when there’s something new. Unsubscribe anytime.</p>}
    {sending === false && <p className="mt-2 text-sm text-slate-700">The local newsletter is paused. <Link className="underline" to="/following?tab=preferences">Follow your community on Beezio</Link>.</p>}
    {message ? <p className="mt-5" role="status">{message}</p> : (sending === true || link?.action === 'unsubscribe') && <form className="mt-5 space-y-3" onSubmit={submit}>
      {!link && <>
        <label className="block font-semibold">Email<input className={inputClass} name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label className="block font-semibold">ZIP code<input className={inputClass} name="zip" autoComplete="postal-code" inputMode="numeric"
          pattern="[0-9]{5}" maxLength={5} defaultValue={params.get('zip')?.slice(0, 5) || ''} required /></label>
      </>}
      <button type="submit" className={submitClass} disabled={busy}>
        {busy ? 'Working…' : link?.action === 'unsubscribe' ? 'Unsubscribe' : link ? 'Confirm subscription' : 'Sign up for local emails'}
      </button>
    </form>}
    {error && <p className="mt-3 text-red-700" role="alert">{error}</p>}
    <Link className="bz-text-link mt-5" to="/deals">Browse local deals</Link>
  </div>;
}

function AccountNewsletter() {
  const { user, profile, loading } = useAuth();
  const userId = user?.id;
  const [preferences, setPreferences] = useState<Preferences>();
  const [zip, setZip] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const profileZip = String(profile?.zip_code || '').slice(0, 5);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    newsletterRequest<Preferences>('account', undefined, controller.signal).then(settings => {
      if (controller.signal.aborted) return;
      setPreferences(settings);
      setZip(settings.zip || profileZip);
    }).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [userId, profileZip]);

  async function save(subscribed: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const settings = await newsletterRequest<Preferences>('account', { subscribed, zip });
      setPreferences(settings);
      setMessage(subscribed ? 'Your local newsletter settings are saved.' : 'You’re unsubscribed.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!loading && !user) return <Navigate to="/auth/login?next=%2Faccount%2Fnewsletter" replace />;
  return <div className="mx-auto max-w-lg">
    <Link className="bz-text-link" to="/account">Back to your account</Link>
    <h1 className="mt-4 text-3xl font-bold">Local newsletter settings</h1>
    {preferences ? <form className="mt-5 space-y-3" onSubmit={event => { event.preventDefault(); void save(true); }}>
      <p>{preferences.subscribed ? 'You’re subscribed.' : 'You’re currently unsubscribed.'}</p>
      <label className="block font-semibold">Newsletter ZIP code<input className={inputClass} value={zip}
        onChange={event => setZip(event.target.value)} autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} required /></label>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="bz-button bz-button-gold">{preferences.subscribed ? 'Save ZIP code' : 'Subscribe to local emails'}</button>
        {preferences.subscribed && <button type="button" disabled={busy} className="bz-button" onClick={() => void save(false)}>Unsubscribe</button>}
      </div>
    </form> : !error && <p role="status" className="mt-4">Loading newsletter settings…</p>}
    {message && <p role="status" className="mt-4">{message}</p>}
    {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
  </div>;
}

export default function LocalNewsletterPage({ account = false }: { account?: boolean }) {
  return <PublicLayout>{account ? <AccountNewsletter /> : <GuestNewsletter />}</PublicLayout>;
}
