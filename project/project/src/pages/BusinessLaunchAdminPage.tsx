import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { PREMIUM_FEATURES, type PremiumFeature, type PremiumSetting, type TicketAuthorization } from '../../shared/businessLaunchControls';

type LaunchControls = { authorizations: TicketAuthorization[]; premium: PremiumSetting[] };
const button = 'min-h-11 rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-50';
const input = 'min-h-11 w-full rounded-lg border border-slate-300 px-3';

async function launchControlsApi<T>(body?: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in as an administrator.');
  const response = await fetch('/.netlify/functions/business-launch-admin', {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) throw new Error(payload?.error || 'Could not access launch controls.');
  return payload;
}

export default function BusinessLaunchAdminPage() {
  const [controls, setControls] = useState<LaunchControls>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [feature, setFeature] = useState<PremiumFeature>('featured_business');
  const [premiumRevision, setPremiumRevision] = useState(0);
  useEffect(() => {
    let active = true;
    launchControlsApi<LaunchControls>().then(data => {
      if (active) setControls(data);
    }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  async function save(body: Record<string, unknown>, message: string) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await launchControlsApi(body);
      setControls(await launchControlsApi<LaunchControls>());
      setNotice(message);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save launch settings.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const selected = controls?.premium.find(setting => setting.feature_key === feature);
  const localDate = new Date().toISOString().slice(0, 10);

  function saveAuthorization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    void save({ action: 'approveAuthorization', ...values }, 'Seller authorization saved.').then(saved => {
      if (saved) form.reset();
    });
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <header>
        <Link className="bz-text-link" to="/admin/platform">Back to administration</Link>
        <h1 className="mt-3 text-3xl font-bold">Business launch controls</h1>
        <Link className="bz-text-link mt-2" to="/admin/town-homepages">Town Homepage Images</Link>
      </header>
      <section id="premium-proposal" className="space-y-2 rounded-xl border bg-white p-4" aria-labelledby="premium-proposal-heading">
        <h2 id="premium-proposal-heading" className="text-xl font-semibold">$4.99 premium proposal</h2>
        <p>Proposed interval: Monthly. Premium billing is disabled.</p>
        <p className="text-sm"><Link className="underline" to="/admin/promotions">Daily deal and featured placement rates and launch waivers</Link></p>
      </section>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {notice && <p role="status" className="text-emerald-800">{notice}</p>}
      {controls && (
        <>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="text-xl font-semibold">Ticket seller verification</h2>
            <p className="my-2 text-sm text-slate-600">Verify the venue or authorized reseller and record the events or venues covered. Ticket checkout is pending.</p>
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={saveAuthorization}>
              <label className="grid gap-1 text-sm font-semibold">Beezio seller profile ID
                <input className={input} name="seller_id" maxLength={36} required />
              </label>
              <label className="grid gap-1 text-sm font-semibold">Verified business name
                <input className={input} name="business_name" maxLength={160} required />
              </label>
              <label className="grid gap-1 text-sm font-semibold">Events or venues covered
                <input className={input} name="authorization_scope" maxLength={500} required />
              </label>
              <label className="grid gap-1 text-sm font-semibold">Authorization reference
                <input className={input} name="verification_reference" maxLength={500} required />
              </label>
              <label className="grid gap-1 text-sm font-semibold">Authorization expires
                <input className={input} name="expires_on" type="date" required />
              </label>
              <button disabled={busy} className={button + ' self-end'}>Record verified authorization</button>
            </form>
            {controls.authorizations.length > 0 && (
              <ul className="mt-5 divide-y">
                {controls.authorizations.map(row => (
                  <li key={row.seller_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div>
                      <p className="font-semibold">{row.business_name}</p>
                      <p className="text-sm">{row.authorization_scope} · {row.expires_on}</p>
                      <p className="text-sm text-slate-600">{row.active ? row.expires_on < localDate ? 'Expired' : 'Authorized' : 'Revoked'}</p>
                    </div>
                    {row.active && <button className="min-h-11 rounded border px-3" type="button" disabled={busy} onClick={() => {
                      void save({ action: 'revokeAuthorization', seller_id: row.seller_id }, 'Seller authorization revoked.');
                    }}>Revoke</button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-xl border bg-white p-4">
            <h2 className="text-xl font-semibold">Future premium features</h2>
            <p className="my-2 text-sm text-slate-600">Prepare proposed pricing and mark features ready for rollout. Premium billing is disabled.</p>
            <label className="grid max-w-sm gap-1 text-sm font-semibold">Feature
              <select className={input} value={feature} onChange={event => setFeature(event.target.value as PremiumFeature)}>
                {Object.entries(PREMIUM_FEATURES).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
              </select>
            </label>
            <form key={feature + ':' + premiumRevision} className="mt-3 grid max-w-sm gap-3" onSubmit={event => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              const price = String(fields.get('price') || '');
              void save({
                action: 'setPremium',
                feature_key: feature,
                proposed_price_cents: price ? Math.round(Number(price) * 100) : null,
                ready_for_launch: fields.has('ready'),
              }, 'Draft premium settings saved.').then(saved => {
                if (saved) setPremiumRevision(value => value + 1);
              });
            }}>
              <label className="grid gap-1 text-sm font-semibold">Proposed price in USD
                <input className={input} name="price" type="number" min="0.01" max="100000" step="0.01"
                  defaultValue={selected?.proposed_price_cents == null ? '' : (selected.proposed_price_cents / 100).toFixed(2)} />
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input name="ready" type="checkbox" defaultChecked={selected?.ready_for_launch} /> Ready for rollout review
              </label>
              <button className={button} disabled={busy}>Save proposed settings</button>
            </form>
          </section>
        </>
      )}
      {!controls && !error && <p role="status">Loading launch controls…</p>}
    </main>
  );
}
