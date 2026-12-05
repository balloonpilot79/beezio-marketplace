import { useEffect, useState, type FormEvent } from 'react';
import AdminLocalClassifieds from '../components/AdminLocalClassifieds';
import { Link } from 'react-router-dom';
import { categoryLabel, fieldLabels, listingPath, listingPrice, reachOptions, type Listing } from '../../shared/classifiedListings';
import { supabase } from '../lib/supabase';
import { buttonClass, inputClass, cardClass, readForm, type Verification } from './classifiedForms';

type Settings = {
  free_listings: number; listing_cents: number; duration_days: number; featured_cents: number;
  expanded_reach_cents: number; package_cents: number[]; fees_enabled: boolean; billing_review_reference: string;
  property_targeting_enabled: boolean; targeting_review_reference: string; max_radius: number;
};
type ReviewListing = Listing & { classified_ad_authorizations?: { feature_days: number | null } | null };
type Report = { id: string; listing_id: string; reason: string; created_at: string; resolved: boolean };
const moneyFields = {
  listing_cents: 'Listing price ($)', featured_cents: 'Featured placement fee ($)',
  expanded_reach_cents: 'Expanded reach fee ($)',
} as const;
type Action = (result: () => PromiseLike<{ error: { message: string } | null }>, message: string) => void;

function AdvertisingSettings({ settings, run, busy }: { settings: Settings; run: Action; busy: boolean }) {
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) || '').trim();
    const cents = (name: string) => Math.round(Number(value(name)) * 100);
    const data = {
      free_listings: Number(value('free_listings')), duration_days: Number(value('duration_days')),
      listing_cents: cents('listing_cents'), featured_cents: cents('featured_cents'), expanded_reach_cents: cents('expanded_reach_cents'),
      package_cents: settings.package_cents.map((_, i) => cents('package' + i)),
      fees_enabled: form.has('fees_enabled'), billing_review_reference: value('billing_review_reference'),
      property_targeting_enabled: form.has('property_targeting_enabled'), targeting_review_reference: value('targeting_review_reference'),
      max_radius: Number(value('max_radius')),
    };
    run(() => supabase.from('classified_settings').update(data).eq('id', true), 'Advertising settings saved.');
  }
  return <details className={cardClass}>
    <summary className="cursor-pointer text-lg font-bold">Pricing and geographic advertising</summary>
    <form onSubmit={save} className="space-y-4">
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-3">
        <label>Free first listings per business<input className={inputClass} type="number" min="0" max="10000" required name="free_listings" defaultValue={settings.free_listings} /></label>
        <label>Listing duration (days)<input className={inputClass} type="number" min="1" max="365" required name="duration_days" defaultValue={settings.duration_days} /></label>
        <label>Maximum custom radius (miles)<input className={inputClass} type="number" min="250" max="3000" required name="max_radius" defaultValue={settings.max_radius} /></label>
        {Object.entries(moneyFields).map(([key, label]) => <label key={key}>{label}
          <input className={inputClass} type="number" min="0" max="10000" step="0.01" required name={key} defaultValue={settings[key as keyof typeof moneyFields] / 100} />
        </label>)}
        {settings.package_cents.map((amount, i) => <label key={i}>Credit package {i + 1} ($)
          <input className={inputClass} type="number" min="0.01" max="10000" step="0.01" required name={'package' + i} defaultValue={amount / 100} />
        </label>)}
      </fieldset>
      <fieldset disabled={busy} className="space-y-2 rounded border p-3">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="fees_enabled" defaultChecked={settings.fees_enabled} /> Enable advertising fees</label>
        <label className="block">Advertising and licensing review reference
          <input className={inputClass} name="billing_review_reference" defaultValue={settings.billing_review_reference} />
        </label>
        <p className="text-sm">Record the completed review for every jurisdiction where paid listings will be offered before enabling fees. Paid ads consume business credits.</p>
      </fieldset>
      <fieldset disabled={busy} className="space-y-2 rounded border p-3">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="property_targeting_enabled" defaultChecked={settings.property_targeting_enabled} /> Enable expanded geographic controls for real estate</label>
        <label className="block">Fair housing targeting review reference
          <input className={inputClass} name="targeting_review_reference" defaultValue={settings.targeting_review_reference} />
        </label>
        <p className="text-sm">Review how geographic options affect housing ad delivery before enabling them. Public marketplace search remains open to everyone.</p>
      </fieldset>
      <button className={buttonClass + ' bg-amber-400'} disabled={busy}>Save settings</button>
    </form>
    {settings.fees_enabled && <form className="grid gap-3 rounded border p-3 sm:grid-cols-3" onSubmit={event => {
      event.preventDefault();
      const value = readForm(event.currentTarget);
      run(() => supabase.rpc('classified_admin_credit', { business_owner: value('owner'), amount_cents: Number(value('package')), payment_reference: value('reference') }), 'Credit package applied.');
    }}>
      <h3 className="font-bold sm:col-span-3">Record a paid credit package</h3>
      <label>Business user ID<input className={inputClass} name="owner" required /></label>
      <label>Package<select className={inputClass} name="package">{settings.package_cents.map((amount, i) => <option key={i} value={amount}>{listingPrice(amount)}</option>)}</select></label>
      <label>Verified payment reference<input className={inputClass} name="reference" minLength={4} required /></label>
      <button className={buttonClass} disabled={busy}>Apply credit package</button>
    </form>}
  </details>;
}

function ListingReview({ item, run, busy }: { item: ReviewListing; run: Action; busy: boolean }) {
  const requestedDays = item.classified_ad_authorizations?.feature_days;
  const update = (fields: Record<string, unknown>, feedback: string) =>
    run(() => supabase.rpc('classified_admin_listing', { listing_id: item.id, ...fields }), feedback);
  return <article className={cardClass} id={'listing-' + item.id}>
    <h3 className="text-lg font-bold">{item.title}</h3>
    <p>{categoryLabel(item.kind, item.category)} · {listingPrice(item.price_cents)} · {item.moderation} · {item.availability}</p>
    <p>{[item.address, item.city, item.state, item.zip, item.county].filter(Boolean).join(', ')}</p>
    <p>{[item.agent_name, item.business_name, item.contact_email, item.contact_phone].filter(Boolean).join(' · ')}</p>
    <p>Reach · {reachOptions[item.reach]}{item.targets.length > 0 && ' · ' + item.targets.join(' / ')}
      {item.radius_miles !== null && ` · ${item.radius_miles} miles from ${item.latitude}, ${item.longitude}`}</p>
    {item.expires_at && <p>Expires {new Date(item.expires_at).toLocaleString()}</p>}
    {requestedDays && <p>Business requested {requestedDays} days of featured placement.</p>}
    {item.featured_until && <p>Featured until {new Date(item.featured_until).toLocaleString()}{item.featured_paid && ' · Sponsored'}</p>}
    <details>
      <summary className="cursor-pointer font-semibold">Review description, photos and links</summary>
      <p className="whitespace-pre-line break-words py-2">{item.description}</p>
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-4">{Object.entries(item.details).map(([name, value]) =>
        <div key={name}><dt className="text-sm text-slate-600">{fieldLabels[name] || name}</dt><dd className="break-words">{value}</dd></div>
      )}</dl>
      <div className="my-3 flex gap-2 overflow-x-auto">{item.photos.map((photo, i) => <img className="h-28 w-36 rounded object-cover" loading="lazy" key={photo + i} src={photo} alt={`Listing photo ${i + 1}`} />)}</div>
      <div className="flex flex-wrap gap-3">
        {item.external_url && <a className="underline" target="_blank" rel="noopener noreferrer" href={item.external_url}>External listing</a>}
        {item.test_drive_url && <a className="underline" target="_blank" rel="noopener noreferrer" href={item.test_drive_url}>Test drive link</a>}
        {item.moderation === 'approved' && <Link to={listingPath(item.kind, item.id)} className="underline">Public listing</Link>}
      </div>
    </details>
    <div className="flex flex-wrap gap-2">
      <button className={buttonClass} disabled={busy} onClick={() => update({ decision: 'approved' }, 'Listing approved.')}>Approve or renew</button>
      <button className={buttonClass} disabled={busy} onClick={() => update({ decision: 'review' }, 'Listing held for review.')}>Hold for review</button>
      <button className={buttonClass} disabled={busy} onClick={() => update({ decision: 'rejected' }, 'Listing declined.')}>Decline</button>
      <button className={buttonClass} disabled={busy} onClick={() => update({ expire_now: true }, 'Listing expired.')}>Expire now</button>
    </div>
    {item.moderation === 'approved' && <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      update({ feature_days: Number(readForm(event.currentTarget)('days')) }, 'Featured placement updated.');
    }}>
      <label>Feature for days<input className={inputClass} name="days" type="number" min="1" max="365" defaultValue={requestedDays ?? 7} required /></label>
      <button disabled={busy} className={buttonClass}>Feature listing</button>
      {item.featured_until && <button type="button" disabled={busy} className={buttonClass} onClick={() => update({ feature_days: 0 }, 'Featured placement removed.')}>Remove placement</button>}
    </form>}
  </article>;
}

export default function AdminClassifiedListings() {
  const [filter, setFilter] = useState('review');
  const [target, setTarget] = useState('');
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<{ settings: Settings; verifications: Verification[]; items: ReviewListing[]; reports: Report[] }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    let items = supabase.from('classified_listings').select('*, classified_ad_authorizations(feature_days)');
    if (target) items = items.eq('id', target);
    else if (filter) items = items.eq('moderation', filter);
    void Promise.all([
      supabase.from('classified_settings').select('*').single().abortSignal(signal),
      supabase.from('classified_verifications').select('*').order('updated_at', { ascending: false }).limit(100).abortSignal(signal),
      items.order('updated_at', { ascending: false }).order('id').range(page * 25, page * 25 + 25).abortSignal(signal),
      supabase.from('classified_reports').select('*').eq('resolved', false).order('created_at', { ascending: false }).limit(100).abortSignal(signal),
    ]).then(([settings, verifications, listings, reports]) => {
      if (signal.aborted) return;
      const error = settings.error || verifications.error || listings.error || reports.error;
      setFailure(error?.message || '');
      if (!error) setData({ settings: settings.data, verifications: verifications.data || [], items: (listings.data || []) as unknown as ReviewListing[], reports: reports.data || [] });
    });
    return () => controller.abort();
  }, [filter, target, page, refresh]);
  const run: Action = async (action, success) => {
    if (busy) return;
    setBusy(true);
    const { error } = await action();
    setBusy(false);
    setMessage(error ? error.message : success);
    if (!error) setRefresh(value => value + 1);
  };
  return <main className="mx-auto max-w-6xl space-y-5 px-4 py-8">
    <Link to="/admin/platform" className="underline">Admin dashboard</Link>
    <h1 className="text-3xl font-bold">Real Estate and Vehicle Advertising</h1>
    <AdminLocalClassifieds />
    {message && <p role="status" className="sticky top-0 z-10 rounded border bg-white p-3">{message}</p>}
    {failure && <p role="alert">Couldn’t load advertising controls. {failure}</p>}
    {!data && !failure && <p role="status">Loading advertising controls…</p>}
    {data && <>
      <AdvertisingSettings key={JSON.stringify(data.settings)} settings={data.settings} run={run} busy={busy} />
      <details className={cardClass}>
        <summary className="cursor-pointer text-lg font-bold">Business verification ({data.verifications.filter(row => row.status === 'review').length} awaiting review)</summary>
        {data.verifications.length === 0 && <p>No verification requests.</p>}
        {data.verifications.map(row => <article className="space-y-2 border-t pt-3" key={row.owner_id + row.kind}>
          <h3 className="font-semibold">{row.business_name}</h3>
          <p>{row.kind === 'property' ? 'Real estate' : 'Dealership'} · {row.license_state} license {row.license_number} · {row.status}</p>
          <p className="break-all text-sm">Business user ID {row.owner_id}</p>
          <div className="flex flex-wrap gap-2">
            {['verified', 'rejected'].filter(status => row.status !== status).map(status => <button key={status} className={buttonClass} disabled={busy} onClick={() =>
              run(() => supabase.rpc('classified_admin_verify', { business_owner: row.owner_id, listing_kind: row.kind, decision: status }), 'Verification updated.')
            }>{status === 'verified' ? 'Confirm verification' : 'Decline or revoke'}</button>)}
          </div>
        </article>)}
      </details>
      <details className={cardClass}>
        <summary className="cursor-pointer text-lg font-bold">Reported listings ({data.reports.length})</summary>
        {!data.reports.length && <p>No open reports.</p>}
        {data.reports.map(report => <article className="space-y-2 border-t pt-3" key={report.id}>
          <p className="whitespace-pre-wrap break-words">{report.reason}</p>
          <p className="text-sm">{new Date(report.created_at).toLocaleString()}</p>
          <div className="flex flex-wrap gap-2">
            <button className={buttonClass} onClick={() => { setTarget(report.listing_id); setPage(0); }}>Review reported listing</button>
            <button className={buttonClass} disabled={busy} onClick={() => run(() => supabase.from('classified_reports').update({ resolved: true }).eq('id', report.id), 'Report resolved.')}>Resolve report</button>
          </div>
        </article>)}
      </details>
      <h2 className="text-xl font-bold">Listing moderation</h2>
      {target ? <button className={buttonClass} onClick={() => setTarget('')}>Back to full queue</button> :
        <label className="block max-w-xs">Moderation status<select className={inputClass} value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
          <option value="review">Awaiting review</option><option value="approved">Approved</option><option value="rejected">Declined</option><option value="">All statuses</option>
        </select></label>}
      {!data.items.length && <p>No matching listings.</p>}
      {data.items.slice(0, 25).map(item => <ListingReview item={item} key={item.id} run={run} busy={busy} />)}
      {(page > 0 || data.items.length > 25) && <nav aria-label="Moderation pages" className="flex gap-2">
        <button className={buttonClass} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <button className={buttonClass} disabled={data.items.length <= 25} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </>}
  </main>;
}
