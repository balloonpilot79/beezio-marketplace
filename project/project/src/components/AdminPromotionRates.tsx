import { useEffect, useState } from 'react';
import { advertisingMoney, advertisingRequest, placementLabel, type AdvertisingRate, type Placement } from '../lib/businessAdvertising';

type LedgerEntry = {
  paypal_env: 'live' | 'sandbox';
  provider_id: string;
  entry_type: 'capture' | 'refund' | 'reversal';
  amount_cents: number;
  paypal_fee_cents: number | null;
  net_cents: number | null;
  created_at: string;
  business_ad_checkouts: { placement: Placement };
};

type Settings = {
  rates: AdvertisingRate[];
  can_change_waivers: boolean;
  ledger: LedgerEntry[];
};

export default function AdminPromotionRates() {
  const [settings, setSettings] = useState<Settings>();
  const [confirming, setConfirming] = useState<Placement>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    advertisingRequest<Settings>('controls').then(setSettings).catch(error => setNotice(error.message));
  }, []);

  async function setWaiver(rate: AdvertisingRate, waived: boolean) {
    setBusy(true);
    setNotice('');
    try {
      await advertisingRequest('controls', { placement: rate.placement, waived, authorized: confirming === rate.placement });
      setSettings(current => current && ({
        ...current, rates: current.rates.map(item => item.placement === rate.placement ? { ...item, fees_waived: waived } : item),
      }));
      setConfirming(undefined);
      setNotice(waived ? 'Advertising fee waiver restored.' : 'Paid advertising activated for this placement.');
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-4xl space-y-4 bg-white p-6 text-slate-900">
    <h1 className="text-2xl font-bold">Advertising fees</h1>
    <p>The Daily Deal fee remains waived until the founder authorizes charges. Featured placement is included with an approved claim and active Growth or Dominance membership.</p>
    <p>Directory listings, standard business websites, seller accounts, and affiliate storefronts are free. Marketplace sales retain their applicable transaction fees.</p>
    {!settings && !notice && <p>Loading advertising settings…</p>}
    {settings && !settings.can_change_waivers && <p>The verified founder admin account can change waivers.</p>}
    {settings?.rates.map(rate => <section key={rate.placement} className="space-y-3 rounded border p-4">
      <h2 className="font-bold">{placementLabel[rate.placement]}</h2>
      {rate.placement === 'featured' ? <p>Included with a qualifying membership. No separate placement charge.</p> : <p>{advertisingMoney(rate.price_cents)} per {rate.duration_days === 1 ? 'day' : 'week'} · {rate.fees_waived ? 'Waiver active' : 'Paid via PayPal'}</p>}
      {rate.placement === 'daily_deal' && settings.can_change_waivers && (
        rate.fees_waived
          ? confirming === rate.placement
            ? <div className="space-x-3">
              <p className="mb-2">Businesses scheduling new placements of this type will pay the regular rate through PayPal.</p>
              <button type="button" disabled={busy} className="rounded bg-yellow-400 px-3 py-2 font-bold" onClick={() => void setWaiver(rate, false)}>
                I authorize these advertising charges
              </button>
              <button type="button" disabled={busy} onClick={() => setConfirming(undefined)}>Cancel</button>
            </div>
            : <button type="button" disabled={busy} className="underline" onClick={() => setConfirming(rate.placement)}>Review activation</button>
          : <button type="button" disabled={busy} className="underline" onClick={() => void setWaiver(rate, true)}>Restore waiver</button>
      )}
    </section>)}
    <p role="status">{notice}</p>
    {settings && <section>
      <h2 className="mb-2 text-lg font-bold">Advertising payments</h2>
      {settings.ledger.length === 0 ? <p>No advertising payments yet.</p> : <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr>{['Date', 'Placement', 'Entry', 'Gross', 'PayPal fee', 'Net', 'PayPal ID'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
          <tbody>{settings.ledger.map(item => <tr className="border-t" key={[item.paypal_env, item.entry_type, item.provider_id].join('/')}>
            <td className="p-2">{new Date(item.created_at).toLocaleDateString()}</td>
            <td className="p-2">{placementLabel[item.business_ad_checkouts.placement]}</td>
            <td className="p-2 capitalize">{item.entry_type}{item.paypal_env === 'sandbox' ? ' (sandbox)' : ''}</td>
            <td className="p-2">{advertisingMoney(item.amount_cents)}</td>
            <td className="p-2">{item.paypal_fee_cents === null ? '—' : advertisingMoney(item.paypal_fee_cents)}</td>
            <td className="p-2">{item.net_cents === null ? '—' : advertisingMoney(item.net_cents)}</td>
            <td className="p-2">{item.provider_id}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>}
  </main>;
}
