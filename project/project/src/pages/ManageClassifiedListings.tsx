import { useEffect, useRef, useState, type FormEvent } from 'react';
import ClassifiedInventoryImport from './ClassifiedInventoryImport';
import { Link, useSearchParams } from 'react-router-dom';
import {
  LISTING_PHOTO_LIMITS, categories, categoryLabel, fieldLabels, generalHousingReach, isRadius, listingFields, listingPath,
  listingPrice, numericFields, reachOptions, type Listing, type ListingKind, type ListingReach,
} from '../../shared/classifiedListings';
import ImageUploader from '../components/ImageUploader';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { classifiedListingContinuation, classifiedListingEntry } from '../utils/classifiedContinuation';
import { readDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { supabase } from '../lib/supabase';
import { inputClass, buttonClass, cardClass, readForm, type Verification } from './classifiedForms';

const kindName = { property: 'Real estate', vehicle: 'Vehicles' };
type ReachConfig = {
  property_targeting_enabled: boolean; max_radius: number; fees_enabled: boolean;
  listing_cents: number; expanded_reach_cents: number; featured_cents: number; free_listings: number;
};
const statuses = { available: 'Available', pending: 'Pending', sold: 'Sold', unavailable: 'Unavailable' };
const engagementLabels: Record<string, string> = {
  view: 'Views', share: 'Shares', contact: 'Contact clicks', external: 'External listing clicks', test_drive: 'Test drive clicks',
};
const requiredDetails = ['acreage', 'year', 'make', 'model', 'mileage', 'condition'];

function VerificationRequest({ kind, verification, onSaved }: {
  kind: ListingKind; verification?: Verification; onSaved: () => void;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = readForm(event.currentTarget);
    setBusy(true);
    const { error } = await supabase.rpc('classified_request_verification', {
      listing_kind: kind, name: value('name'), license: value('license'), state_code: value('state'),
    });
    setBusy(false);
    setMessage(error ? error.message : 'Verification sent for review.');
    if (!error) onSaved();
  }
  return <section className={cardClass}>
    <h2 className="text-lg font-bold">{kind === 'property' ? 'Real estate verification' : 'Dealership verification'}</h2>
    <p>{verification?.status === 'review' ? 'Your verification is awaiting review.' :
      verification?.status === 'rejected' ? 'Verification was declined. You can update your details and resubmit.' :
        'Optional for private owners. Professionals can request verification for business inventory tools.'}</p>
    {verification?.status !== 'review' && <form onSubmit={save} className="grid gap-3 sm:grid-cols-3">
      <label>{kind === 'property' ? 'Licensed brokerage name' : 'Licensed dealership name'}
        <input name="name" className={inputClass} required maxLength={150} defaultValue={verification?.business_name} />
      </label>
      <label>License number<input name="license" className={inputClass} required maxLength={80} defaultValue={verification?.license_number} /></label>
      <label>Licensing state<input name="state" className={inputClass} required maxLength={2} pattern="[A-Za-z]{2}" defaultValue={verification?.license_state} /></label>
      <button disabled={busy} className={buttonClass}>Request verification</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}

function ListingEditor({ kind, item, owner, privateOwner, config, initialLocation, initialCategory, onSaved, onCancel }: {
  kind: ListingKind; item?: Listing; owner: string; privateOwner: boolean; config: ReachConfig; initialLocation: DirectoryLocation | null; initialCategory: string; onSaved: () => void; onCancel: () => void;
}) {
  const [category, setCategory] = useState(item?.category || initialCategory || Object.keys(categories[kind])[0]);
  const [reach, setReach] = useState<ListingReach>(item?.reach || 'local');
  const [geocoding, setGeocoding] = useState(false);
  const [photos, setPhotos] = useState<string[]>(item?.photos || []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const submitting = useRef(false);
  const [uncertainSave, setUncertainSave] = useState(false);
  const photoLimit = LISTING_PHOTO_LIMITS[kind];
  const hasExistingExtraPhotos = photos.length > photoLimit;
  const photosChanged = photos !== item?.photos;
  const fields = listingFields(kind, category);
  const land = ['farmland', 'recreation', 'lots', 'acreages'].includes(category);
  const eligibleReach = Object.entries(reachOptions).filter(([key]) => kind === 'vehicle' || config.property_targeting_enabled || generalHousingReach.includes(key));
  async function findCoordinates(form: HTMLFormElement) {
    const value = readForm(form);
    const address = value('address');
    const city = value('city');
    const state = value('state').toUpperCase();
    const zip = value('zip');
    if (!address || !city || !/^[A-Z]{2}$/.test(state) || !/^\d{5}$/.test(zip)) {
      setMessage('Enter the street address, city, state and ZIP code first.');
      return;
    }
    setMessage('');
    setGeocoding(true);
    try {
      const response = await fetch('/.netlify/functions/classified-area?' + new URLSearchParams({ address, city, state, zip }));
      if (!response.ok) throw new Error('Address lookup is temporarily unavailable.');
      const point = await response.json();
      if (!Number.isFinite(point?.lat) || !Number.isFinite(point?.lon)) throw new Error('Address could not be mapped. Enter the coordinates from the listing’s map.');
      const latitude = form.elements.namedItem('latitude');
      const longitude = form.elements.namedItem('longitude');
      if (latitude instanceof HTMLInputElement && longitude instanceof HTMLInputElement) {
        latitude.value = String(point.lat);
        longitude.value = String(point.lon);
        setMessage('Coordinates added. Confirm they match the actual listing location.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Address lookup failed.');
    } finally {
      setGeocoding(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || uncertainSave) return;
    const value = readForm(event.currentTarget);
    if (!photos.length) { setMessage('Add at least one photo.'); return; }
    if (hasExistingExtraPhotos && photosChanged) {
      setMessage(`Keep ${photoLimit} photos or fewer when changing this gallery.`);
      return;
    }
    if (!value('contact_email') && !value('contact_phone').replace(/[^+0-9]/g, '')) { setMessage('Enter a public contact email or phone number.'); return; }
    if (photosChanged && value('photo_attestation') !== 'on') { setMessage('Confirm you have permission to use these listing photos.'); return; }
    const details = Object.fromEntries(fields.flatMap(key => {
      const data = value(key);
      return data ? [[key, key === 'vin' ? data.toUpperCase() : data]] : [];
    }));
    const scope = value('reach') as ListingReach;
    const radius = scope === 'custom' ? Number(value('radius_miles')) : isRadius(scope) ? Number(scope) : null;
    submitting.current = true;
    setBusy(true);
    setMessage('');
    let mayRetry = false;
    try {
      const { data: savedId, error } = await supabase.rpc('classified_save', {
        listing_id: item?.id || null,
        fields: {
          kind, category, private_owner: privateOwner, owner_attestation: value('owner_attestation') === 'on', title: value('title'), description: value('description'),
          price_cents: Math.round(Number(value('price')) * 100),
          city: value('city'), state: value('state').toUpperCase(), zip: value('zip'),
          county: value('county').replace(/ County$/i, ''), address: value('address'),
          latitude: radius === null ? null : Number(value('latitude')),
          longitude: radius === null ? null : Number(value('longitude')),
          photos, details, agent_name: value('agent_name'), contact_email: value('contact_email'),
          contact_phone: value('contact_phone').replace(/[^+0-9]/g, ''), external_url: privateOwner ? '' : value('external_url'),
          test_drive_url: privateOwner ? '' : value('test_drive_url'), reach: scope, radius_miles: radius,
          targets: ['cities', 'counties'].includes(scope) ? value('targets').split(/\r?\n/).map(line => line.trim()).filter(Boolean) : [],
          availability: value('availability'),
        },
      });
      if (error && /^[0-9A-Z]{5}$/.test(error.code || '')) {
        // A PostgreSQL rejection rolls back the call, so correction is safe.
        mayRetry = true;
        setMessage(error.message);
      } else if (error || !savedId) {
        setUncertainSave(true);
        setMessage('Submission could not be confirmed. Check your listings before submitting again. ' + (error?.message || ''));
      } else onSaved();
    } catch {
      setUncertainSave(true);
      setMessage('Submission could not be confirmed. Check your listings before submitting again.');
    } finally {
      // Keep the synchronous latch closed after a success or uncertain write until unmount.
      submitting.current = !mayRetry;
      setBusy(false);
    }
  }
  return <form className={cardClass} onSubmit={save}>
    <h2 className="text-xl font-bold">{item ? 'Edit listing' : kind === 'property' ? 'Add property' : 'Add vehicle'}</h2>
    <p className="text-sm text-slate-600">Use the actual property or vehicle location. Your browsing town is only a starting point. Contact information is public; buyers arrange transactions directly with you.</p>
    <fieldset className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" disabled={busy || uncertainSave}>
      <label>Category<select className={inputClass} value={category} onChange={event => setCategory(event.target.value)}>
        {Object.entries(categories[kind]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Title<input className={inputClass} name="title" defaultValue={item?.title} minLength={3} maxLength={150} required /></label>
      <label>{kind === 'property' ? 'Asking price ($)' : 'Price ($)'}<input className={inputClass} name="price" type="number" min="0" max="21474836.47" step="0.01" defaultValue={item ? item.price_cents / 100 : undefined} required /></label>
      <label className="sm:col-span-2 lg:col-span-3">Description<textarea className={inputClass} name="description" defaultValue={item?.description} minLength={3} maxLength={10000} rows={4} required /></label>
      {fields.map(name => {
        const options = name === 'condition' ? ['New', 'Used'] : name === 'price_type' ? ['Sale', 'Lease'] : null;
        const required = requiredDetails.includes(name) && (name !== 'acreage' || land);
        const initial = item?.details[name] || (category === 'rentals' && name === 'price_type' ? 'Lease' : '');
        return <label key={name}>{fieldLabels[name]}
          {options ? <select className={inputClass} name={name} required={required} defaultValue={initial}>
            <option value="">Select</option>{options.map(option => <option key={option}>{option}</option>)}
          </select> : <input className={inputClass} name={name} defaultValue={initial}
            type={numericFields.includes(name) ? 'number' : 'text'} required={required}
            step={['year', 'mileage', 'sqft', 'bedrooms'].includes(name) ? '1' : 'any'}
            min={name === 'year' ? 1886 : 0} max={name === 'year' ? new Date().getFullYear() + 2 : undefined}
            maxLength={name === 'vin' ? 17 : 500} />}
        </label>;
      })}
      <label>Street address<input className={inputClass} name="address" maxLength={200} defaultValue={item?.address} /></label>
      <label>City<input className={inputClass} name="city" maxLength={100} defaultValue={item?.city ?? initialLocation?.city} required /></label>
      <label>State<input className={inputClass} name="state" pattern="[A-Za-z]{2}" maxLength={2} defaultValue={item?.state ?? initialLocation?.state} required /></label>
      <label>ZIP code<input className={inputClass} name="zip" pattern="[0-9]{5}" inputMode="numeric" maxLength={5} defaultValue={item?.zip ?? initialLocation?.zip} required /></label>
      <label>County<input className={inputClass} name="county" maxLength={100} defaultValue={item?.county} required={land} /></label>
      {(privateOwner || kind === 'property') && <label>{privateOwner ? 'Your public contact name' : 'Agent name'}<input className={inputClass} name="agent_name" maxLength={150} defaultValue={item?.agent_name} required /></label>}
      <label>Public contact email<input className={inputClass} name="contact_email" type="email" defaultValue={item?.contact_email} /></label>
      <label>Public contact phone<input className={inputClass} name="contact_phone" type="tel" defaultValue={item?.contact_phone} /></label>
      {!privateOwner && <label>External listing URL<input className={inputClass} name="external_url" type="url" pattern="https://.+" defaultValue={item?.external_url} /></label>}
      {kind === 'vehicle' && !privateOwner && <label>Test drive request URL<input className={inputClass} name="test_drive_url" type="url" pattern="https://.+" defaultValue={item?.test_drive_url} /></label>}
      <label>Availability<select className={inputClass} name="availability" defaultValue={item?.availability || 'available'}>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Advertise to<select name="reach" className={inputClass} value={reach} onChange={event => setReach(event.target.value as ListingReach)}>
        {eligibleReach.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        {!eligibleReach.some(([key]) => key === reach) && <option value={reach} disabled>{reachOptions[reach]} (currently restricted)</option>}
      </select></label>
      {reach === 'custom' && <label>Radius in miles<input className={inputClass} name="radius_miles" type="number" min="1" max={config.max_radius} defaultValue={item?.radius_miles || ''} required /></label>}
      {isRadius(reach) && <>
        <label>Listing latitude<input className={inputClass} name="latitude" type="number" min="-90" max="90" step="any" defaultValue={item?.latitude ?? ''} required /></label>
        <label>Listing longitude<input className={inputClass} name="longitude" type="number" min="-180" max="180" step="any" defaultValue={item?.longitude ?? ''} required /></label>
        <button type="button" className={buttonClass + ' self-end'} disabled={geocoding}
          onClick={event => { if (event.currentTarget.form) void findCoordinates(event.currentTarget.form); }}>
          {geocoding ? 'Looking up address…' : 'Find coordinates from address'}
        </button>
        <p className="text-sm sm:col-span-2 lg:col-span-3">Use the map coordinates of the physical listing location as the center of the advertising radius.</p>
      </>}
      {['cities', 'counties'].includes(reach) && <label className="sm:col-span-2 lg:col-span-3">
        {reach === 'cities' ? 'Target cities (City, ST)' : 'Target counties (County, ST)'}. Enter one per line.
        <textarea className={inputClass} name="targets" defaultValue={item?.targets.join('\n')} maxLength={3000} rows={3} required />
      </label>}
    </fieldset>
    {privateOwner && <label className="flex items-start gap-2">
      <input type="checkbox" name="owner_attestation" required />
      <span>I own this vehicle or property, or am its landlord, and I’m listing it for myself. I’m responsible for following the rules that apply to my listing.</span>
    </label>}
    <p className="text-sm">Enter at least one public contact method. Changes to listing content go through review.</p>
    {kind === 'property' && !config.property_targeting_enabled && <p className="text-sm">Property ads can appear on local, statewide or nationwide community pages during launch. All approved listings appear in public search.</p>}
    <fieldset disabled={busy || uncertainSave} className="space-y-2">
      <legend className="font-bold">Listing photos</legend>
      <p className="text-sm text-slate-600">{photos.length} photos · limit {photoLimit}. The first photo is the cover image. Only upload your own photos or photos you have permission to use.</p>
      <div className="flex flex-wrap gap-2">
        {photos.map((photo, index) => <div key={photo + index} className="space-y-1">
          <img src={photo} alt={`Listing photo ${index + 1}`} className="h-20 w-24 rounded object-cover" />
          {index > 0 && <button type="button" className="block text-sm underline"
            onClick={() => setPhotos(value => [value[index], ...value.filter((_, i) => i !== index)])}>Make cover</button>}
          <button type="button" className="text-sm underline" onClick={() => setPhotos(value => value.filter((_, i) => i !== index))}>Remove <span className="sr-only">photo {index + 1}</span></button>
        </div>)}
      </div>
      {hasExistingExtraPhotos && <p className="text-sm text-slate-600">
        You can keep the existing gallery when editing other details. To change the gallery, save with {photoLimit} photos or fewer.
      </p>}
      {photosChanged && <label className="flex items-start gap-2"><input name="photo_attestation" type="checkbox" required /> <span>These are photos I took or have permission to use for this actual listing.</span></label>}
      {photos.length < photoLimit && <ImageUploader key={photos.length} label="Upload photo" currentImageUrl=""
        folderPath={owner + '/classifieds'} onImageUpload={photo => { if (photo) setPhotos(value => [...value, photo].slice(0, photoLimit)); }} />}
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <button className={buttonClass + ' bg-amber-400'} disabled={busy || uncertainSave}>{busy ? 'Saving…' : 'Submit for review'}</button>
      <button type="button" className={buttonClass} onClick={onCancel} disabled={busy}>{uncertainSave ? 'Check my listings' : 'Cancel'}</button>
    </div>
    {message && <p role="alert">{message}</p>}
  </form>;
}

function ListingAnalytics({ id }: { id: string }) {
  const [rows, setRows] = useState<{ event: string; region: string; total: number }[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void supabase.rpc('classified_owner_stats', { id_filter: id }).abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted) { setRows(data || []); setFailed(Boolean(error)); }
    });
    return () => controller.abort();
  }, [id]);
  if (failed || !rows) return <p role="status">{failed ? 'Analytics are unavailable.' : 'Loading analytics…'}</p>;
  const regions = [...new Set(rows.map(row => row.region).filter(Boolean))].sort();
  return <div className="space-y-1">
    <p className="font-semibold">Engagement in the last 30 days</p>
    <dl className="flex flex-wrap gap-4">{Object.entries(engagementLabels).map(([key, label]) => <div key={key}><dt className="text-sm">{label}</dt>
      <dd className="font-bold">{rows.reduce((total, row) => total + (row.event === key ? Number(row.total) : 0), 0)}</dd></div>)}</dl>
    {regions.length > 0 && <p className="text-sm">Engagement by state · {regions.map(region => region + ' ' + rows.reduce((total, row) => total + (row.region === region ? Number(row.total) : 0), 0)).join(' · ')}</p>}
  </div>;
}

function OpenHouse({ listing }: { listing: Listing }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = readForm(form);
    const opens = new Date(value('opens'));
    const closes = new Date(value('closes'));
    if (!Number.isFinite(+opens) || !Number.isFinite(+closes) || closes <= opens) {
      setMessage('Choose a start time and a later end time.');
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc('classified_open_house', {
      listing_id: listing.id, opens_at: opens.toISOString(), closes_at: closes.toISOString(),
    });
    setBusy(false);
    setMessage(error ? error.message : 'Open house added to Upcoming Events.');
    if (!error) form.reset();
  }
  return <details className="rounded border p-3">
    <summary className="cursor-pointer font-semibold">Schedule an open house</summary>
    <form onSubmit={save} className="mt-2 grid gap-2 sm:grid-cols-2">
      <label>Starts (local time)<input className={inputClass} name="opens" type="datetime-local" required /></label>
      <label>Ends (local time)<input className={inputClass} name="closes" type="datetime-local" required /></label>
      <button className={buttonClass} disabled={busy}>Publish open house</button>
      <Link className="self-center underline" to="/business/events">Manage open houses</Link>
    </form>
    {message && <p role="status">{message}</p>}
  </details>;
}

function AdvertisingAuthorization({ item, config }: { item: Listing; config: ReachConfig }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function authorize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const days = Number(readForm(event.currentTarget)('days')) || null;
    setBusy(true);
    const { error } = await supabase.rpc('classified_authorize_ad', {
      id_filter: item.id, max_listing_cents: config.listing_cents, max_reach_cents: config.expanded_reach_cents,
      requested_feature_days: days, max_feature_cents: days ? config.featured_cents : null,
    });
    setBusy(false);
    setMessage(error ? error.message : 'Advertising terms authorized for admin review.');
  }
  return <details className="rounded border p-3">
    <summary className="cursor-pointer font-semibold">Authorize advertising and request placement</summary>
    <form onSubmit={authorize} className="mt-2 space-y-2">
      <p>Up to {listingPrice(config.listing_cents)} per advertising period. The first {config.free_listings} listings are eligible for a free first period.</p>
      {item.reach !== 'local' && <p>Expanded advertising reach is {listingPrice(config.expanded_reach_cents)} for the period.</p>}
      {item.moderation === 'approved' && item.availability === 'available' && <label className="block max-w-xs">
        Optional featured placement, {listingPrice(config.featured_cents)}. Enter days to request it.
        <input className={inputClass} name="days" type="number" min="1" max="365" />
      </label>}
      <button className={buttonClass} disabled={busy}>Authorize shown charges</button>
    </form>
    {message && <p role="status">{message}</p>}
  </details>;
}

export default function ManageClassifiedListings() {
  const { user, hasRole } = useAuth();
  const [params] = useSearchParams();
  const kind = params.get('kind') === 'vehicle' ? 'vehicle' : 'property';
  // Remount on owner or kind changes so an editor cannot leak old account data.
  return <OwnerListings key={JSON.stringify([user?.id, hasRole('seller'), hasRole('admin'), kind])} kind={kind} />;
}

function OwnerListings({kind}: {kind: ListingKind}) {
  const { user, hasRole } = useAuth();
  const allowed = hasRole('seller') || hasRole('admin');
  const [params, setParams] = useSearchParams();
  const continuation = classifiedListingContinuation('/business/listings?' + params.toString());
  const entryParams = new URLSearchParams(continuation?.split('?')[1] || '');
  const initialLocation = readDirectoryLocation(entryParams);
  const initialCategory = entryParams.get('category') || '';
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [loaded, setLoaded] = useState<{ scope: string; verifications: Verification[]; items: Listing[]; config: ReachConfig; balance: number }>();
  const [editor, setEditor] = useState<Listing | 'new-private' | 'new-professional'>();
  const [analytics, setAnalytics] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const owner = allowed ? user?.id : undefined;
  const scope = [owner, kind, page].join(':');
  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    const signal = controller.signal;
    void Promise.all([
      supabase.from('classified_verifications').select('*').eq('owner_id', owner).abortSignal(signal),
      supabase.from('classified_listings').select('*').eq('owner_id', owner).eq('kind', kind)
        .order('updated_at', { ascending: false }).order('id').range(page * 24, page * 24 + 24).abortSignal(signal),
      supabase.rpc('classified_reach_options').single().abortSignal(signal),
      supabase.rpc('classified_owner_credit_balance').abortSignal(signal),
    ]).then(([verification, inventory, config, balance]) => {
      if (signal.aborted) return;
      const failure = verification.error || inventory.error || config.error || balance.error;
      setError(failure?.message || '');
      if (!failure) setLoaded({ scope, verifications: verification.data || [], items: inventory.data || [],
        config: config.data as ReachConfig, balance: Number(balance.data) });
    });
    return () => controller.abort();
  }, [owner, kind, page, scope, refresh]);
  const reload = () => { setLoaded(undefined); setRefresh(value => value + 1); };
  const data = loaded?.scope === scope ? loaded : undefined;
  const verification = data?.verifications.find(row => row.kind === kind);
  async function changeStatus(item: Listing, availability: string, renew = false) {
    setBusy(true);
    const { error: failure } = await supabase.rpc('classified_owner_status', {
      listing_id: item.id, new_status: availability, request_renewal: renew,
    });
    setBusy(false);
    setMessage(failure ? failure.message : renew ? 'Renewal submitted for review.' : 'Availability updated.');
    if (!failure) reload();
  }

  return <main className="mx-auto max-w-6xl space-y-5 px-4 py-8">
    <nav aria-label="Business tools" className="flex flex-wrap gap-3">
      <Link className="underline" to="/business">Business dashboard</Link>
      <Link className="underline" to="/store-builder">Set up your business page</Link>
    </nav>
    <h1 className="text-3xl font-bold">Real Estate and Vehicle Listings</h1>
    <Link className="font-semibold underline" to="/business/audience">Audience and announcements</Link>
    {!allowed ? <p>A seller business account is required to manage advertising listings.</p> : <>
      <div className="flex gap-2" aria-label="Listing type">
        {(Object.keys(kindName) as ListingKind[]).map(value => <button key={value} className={buttonClass + ' aria-pressed:bg-amber-300'} aria-pressed={kind === value}
          onClick={() => { if (value !== kind) setParams(new URLSearchParams(classifiedListingEntry(value, initialLocation).split('?')[1])); }}>{kindName[value]}</button>)}
      </div>
      {data && <p>{kind === 'property' ? 'Standard property listings are free. Private owners do not need a professional license to submit a listing for review.' : data.config.fees_enabled ? 'Advertising credit balance · ' + listingPrice(data.balance) : 'Advertising fees are waived during launch.'}</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">Couldn’t load advertising listings. <button className="underline" onClick={reload}>Try again</button></p>}
      {!data && !error && <p role="status">Loading your listings…</p>}

      {data && verification?.status === 'verified' && <p className="font-semibold">Verified for {verification.business_name}</p>}
      {data && verification?.status === 'verified' && <ClassifiedInventoryImport key={owner + ':' + kind} kind={kind} onImported={() => { setPage(0); reload(); }} />}
      {data && (editor
        ? <ListingEditor key={typeof editor === 'string' ? editor + kind : editor.id} kind={kind}
          item={typeof editor === 'string' ? undefined : editor}
          privateOwner={editor === 'new-private' || (typeof editor !== 'string' && editor.private_owner === true)}
          owner={owner!} config={data.config} initialLocation={initialLocation} initialCategory={initialCategory} onCancel={() => { setEditor(undefined); reload(); }}
          onSaved={() => { setEditor(undefined); setMessage('Listing submitted for review.'); setPage(0); reload(); }} />
        : <div className="space-y-3">
          <button className={buttonClass + ' bg-amber-400'} onClick={() => setEditor('new-private')}>
            {kind === 'property' ? 'List my property or rental' : 'List my vehicle'}
          </button>
          <p className="text-sm text-slate-600">Free, contact-only listing for your own property or vehicle. No agent, brokerage or dealer license required.</p>
          {verification?.status === 'verified'
            ? <button className={buttonClass} onClick={() => setEditor('new-professional')}>{kind === 'property' ? 'Add brokerage listing' : 'Add dealership listing'}</button>
            : <details><summary className="cursor-pointer font-semibold">Professional listing tools and verification</summary>
                <VerificationRequest key={kind} kind={kind} verification={verification} onSaved={reload} />
              </details>}
        </div>)}
      {data?.items.slice(0, 24).map(item => {
        const expired = item.expires_at !== null && Date.parse(item.expires_at) <= Date.now();
        const publicListing = Boolean(item.expires_at) && !expired && item.moderation === 'approved' && ['available', 'pending'].includes(item.availability) && (item.private_owner || verification?.status === 'verified');
        return <section className={cardClass} key={item.id}>
          <h2 className="text-lg font-bold">{item.title}</h2>
          <p>{categoryLabel(kind, item.category)} · {statuses[item.availability]} · {expired && item.moderation === 'approved' ? 'Expired' : item.moderation === 'review' ? 'Awaiting review' : item.moderation === 'approved' ? 'Approved' : 'Declined'}</p>
          {item.expires_at && <p className="text-sm">Advertising period ends {new Date(item.expires_at).toLocaleDateString()}</p>}
          <div className="flex flex-wrap gap-2">
            {(item.private_owner || verification?.status === 'verified') && <button className={buttonClass} onClick={() => { setEditor(item); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>}
            <label className="flex items-center gap-2">Status<select className={inputClass} value={item.availability} disabled={busy}
              onChange={event => void changeStatus(item, event.target.value)}>{Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {expired && item.moderation !== 'review' && (item.private_owner || verification?.status === 'verified') && <button className={buttonClass} disabled={busy} onClick={() => void changeStatus(item, 'available', true)}>Request renewal</button>}
            {publicListing && <Link className={buttonClass} to={listingPath(kind, item.id)}>View &amp; share public listing</Link>}
            <button className={buttonClass} aria-expanded={analytics === item.id} onClick={() => setAnalytics(analytics === item.id ? '' : item.id)}>Analytics</button>
          </div>
          {analytics === item.id && <ListingAnalytics id={item.id} />}
          {kind === 'vehicle' && !item.private_owner && data.config.fees_enabled && verification?.status === 'verified' && <AdvertisingAuthorization item={item} config={data.config} />}
          {kind === 'property' && !item.private_owner && publicListing && item.availability === 'available' && item.address && <OpenHouse listing={item} />}
        </section>;
      })}
      {data && (page > 0 || data.items.length > 24) && <nav className="flex gap-3" aria-label="Your listing pages">
        <button className={buttonClass} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        <button className={buttonClass} disabled={data.items.length <= 24} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </>}
  </main>;
}
