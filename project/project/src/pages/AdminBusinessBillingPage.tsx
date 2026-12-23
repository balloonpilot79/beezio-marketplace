import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import AdminPricingDrafts from '../components/AdminPricingDrafts';
import { supabase } from '../lib/supabase';
import { billingFlags, type BillingFlag, type BillingSettings } from '../utils/businessBillingClient';

const keys = Object.keys(billingFlags) as BillingFlag[];
const columns = keys.join(',');
const detail: Record<BillingFlag, string> = {
  billing_enabled: 'Allow new business billing sessions. Existing PayPal payment records are kept.',
  paid_boosts_enabled: 'Allow new one-time paid boost purchases.',
  paid_subscriptions_enabled: 'Allow new paid business subscriptions.',
  paid_daily_deals_enabled: 'Allow new standalone paid Daily Deal purchases.',
  referral_commissions_enabled: 'Allow new eligible business referral commissions. Existing records are not removed.',
};

export default function AdminBusinessBillingPage() {
  const [settings, setSettings] = useState<BillingSettings>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<BillingFlag>();
  const [revision, setRevision] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    let dead = false;
    setSettings(undefined); setError('');
    void supabase.from('platform_settings').select(columns).eq('id', 1).single()
      .then(({ data, error: failure }) => {
        if (dead) return;
        if (failure || !data || !keys.every(key => typeof (data as unknown as BillingSettings)[key] === 'boolean')) {
          setError('Billing settings are unavailable. No changes were made.'); return;
        }
        setSettings(data as unknown as BillingSettings);
      }).catch(() => { if (!dead) setError('Billing settings are unavailable.'); });
    return () => { dead = true; };
  }, [revision]);

  async function toggle(key: BillingFlag) {
    if (saving.current || !settings) return;
    const before = settings[key];
    const resultValue = !before;
    if (!window.confirm(`${resultValue ? 'Enable' : 'Pause'} ${billingFlags[key].toLowerCase()}?`)) return;
    saving.current = true; setBusy(key); setError(''); setNotice('');
    try {
      const { data, error: failure } = await supabase.from('platform_settings').update({ [key]: resultValue })
        .eq('id', 1).eq(key, before).select(columns).single();
      if (failure || !data || (data as unknown as BillingSettings)[key] !== resultValue) throw new Error('Could not verify the save. Check your admin access or refresh settings.');
      setSettings(data as unknown as BillingSettings);
      setNotice(`${billingFlags[key]}: ${resultValue ? 'on' : 'paused'}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not verify the save.'); }
    finally { saving.current = false; setBusy(undefined); }
  }

  return <PublicLayout contentClassName="max-w-3xl space-y-5">
    <Link to="/admin/platform" className="bz-text-link">Back to platform admin</Link>
    <header><h1 className="text-3xl font-bold">Business billing controls</h1>
      <p className="mt-2">These switches apply to Beezio’s business billing engine. A switch being on does not prove live PayPal plan IDs are configured.</p></header>
    <AdminPricingDrafts />
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice || (!settings && !error ? 'Loading billing settings…' : '')}</p>
    {settings && <ul className="space-y-3">{keys.map(key => <li className="bz-panel flex flex-wrap items-center justify-between gap-3 p-4" key={key}>
      <div><p className="font-semibold">{billingFlags[key]}</p><p className="text-sm text-slate-600">{detail[key]}</p></div>
      <button type="button" role="switch" aria-checked={settings[key]} aria-label={billingFlags[key]} disabled={Boolean(busy)}
        className="bz-button bz-button-outline" onClick={() => void toggle(key)}>{busy === key ? 'Saving…' : settings[key] ? 'On' : 'Paused'}</button>
    </li>)}</ul>}
    <button className="bz-button bz-button-outline" type="button" disabled={Boolean(busy)} onClick={() => setRevision(n => n + 1)}>Refresh settings</button>
  </PublicLayout>;
}
