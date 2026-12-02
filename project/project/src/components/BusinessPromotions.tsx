import { activityPath } from '../../shared/publicBusinessActivity';
import ActivityShareButton from './ActivityShareButton';
import BusinessListStatus from './BusinessListStatus';
import { useOwnedBusinessList } from '../hooks/useOwnedBusinessList';
import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {supabase} from '../lib/supabase';
import {useAuth} from '../contexts/AuthContextMultiRole';
import ImageUploader from './ImageUploader';
import { ArrowRight, Store } from 'lucide-react';
import { useBusinessActivity, type Activity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';
import { getLocalActivity } from '../utils/localActivity';
type Promotion={id:string;product_id:string|null;owner_user_id:string;title:string;description:string;city:string;state:string;zip:string;placement:string;beezio_exclusive:boolean;starts_at:string;ends_at:string;cancelled:boolean};
import { advertisingMoney, advertisingRequest, type AdvertisingRate, type Placement } from '../lib/businessAdvertising';
const fields='id,product_id,owner_user_id,title,description,city,state,zip,placement,starts_at,ends_at,cancelled,beezio_exclusive';
export function useFeaturedBusinesses(
  location: DirectoryLocation | null, stores: PublicStore[], coordinates: ZipCoordinates | null,
) {
  const { rows } = useBusinessActivity('featured', location?.state);
  const placements = location ? getLocalActivity(rows, location, coordinates, rows.length) : rows;
  const storesByOwner = new Map(stores.map(store => [store.businessOwnerId, store]));
  const seen = new Set<string>();
  return placements.flatMap(placement => {
    const store = storesByOwner.get(placement.owner_user_id);
    if (!store?.storePath || seen.has(placement.owner_user_id)) return [];
    seen.add(placement.owner_user_id);
    return [{ store, path: store.storePath }];
  }).slice(0, 4);
}

export function LocalPromotions({ featured }: { featured: ReturnType<typeof useFeaturedBusinesses> }) {
  if (!featured.length) return null;
  return (
    <section className="hm-stores-section" aria-labelledby="featured-business-heading">
      <div className="hm-section-heading">
        <h2 id="featured-business-heading">{featured.length === 1 ? 'Featured business' : 'Featured businesses'}</h2>
      </div>
      <div className="hm-store-grid">
        {featured.map(({ store, path }) => (
          <Link key={store.slug} to={path} className="hm-store-card">
            {store.cover || store.image
              ? <img src={store.cover || store.image || ''} alt="" loading="lazy" />
              : <div className="hm-store-image-placeholder"><Store size={36} aria-hidden="true" /></div>}
            <div>
              <h3>{store.name}</h3>
              {store.directory && <p>{store.directory.category} · {store.directory.city}, {store.directory.state}</p>}
              <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold">Visit business <ArrowRight size={15} /></span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

const day = 24 * 60 * 60 * 1000;
const inputClass = 'block w-full rounded border p-2 text-slate-900';
const buttonClass = 'rounded bg-yellow-400 p-3 font-bold disabled:opacity-50';

type CheckoutResult = { approval_url?: string; paid?: boolean; message?: string };

export default function BusinessPromotions() {
  const { user, profile, hasRole } = useAuth();
  const allowed = hasRole('seller') || hasRole('admin');
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState<{ id: string; title: string }[]>([]);
  const [selected, setSelected] = useState('');
  const [photo, setPhoto] = useState('');
  const [preview, setPreview] = useState<Partial<Activity>>({});
  const [rates, setRates] = useState<AdvertisingRate[]>([]);
  const { rows, loading, error: loadError, reload: load } = useOwnedBusinessList<Promotion>(
    allowed ? user?.id : undefined, 'business_promotions', fields, 'starts_at', false,
  );
  const [kind, setKind] = useState<Placement>('daily_deal');
  const [days, setDays] = useState(1);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const retry = useRef<{ fingerprint: string; id: string }>();
  const rate = rates.find(item => item.placement === kind);
  const count = kind === 'daily_deal' ? days : 1;
  const total = count * (rate?.price_cents || 0);
  const adId = params.get('ad');
  const returned = params.get('paypal');

  useEffect(() => {
    if (!allowed || !user) return;
    supabase.from('products').select('id,title').in('seller_id', [user.id, profile?.id || user.id])
      .eq('is_active', true).order('title').limit(500)
      .then(({ data }) => setProducts(data || []));
    supabase.from('business_promotion_rates').select('placement,price_cents,duration_days,fees_waived')
      .then(({ data, error }) => {
        if (error) setMessage('Advertising rates are temporarily unavailable.');
        else setRates((data || []) as AdvertisingRate[]);
      });
  }, [user?.id, profile?.id, allowed]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !allowed || busy || !rate) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) || '').trim();
    const start = new Date(value('start'));
    if (!Number.isFinite(+start)) {
      setMessage('Choose a valid start time.');
      return;
    }
    const details = {
      placement: kind, product_id: selected || null, title: value('title'), description: value('description'),
      city: value('city'), state: value('state').toUpperCase(), zip: value('zip'), image_url: photo || null,
      beezio_exclusive: kind === 'daily_deal' && form.has('beezio_exclusive'),
    };
    if (details.beezio_exclusive && !details.description) {
      setMessage('Add details so customers know how to claim this offer.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (!rate.fees_waived) {
        const draft = { ...details, start: start.toISOString(), count, expected_cents: total };
        const fingerprint = JSON.stringify(draft);
        if (retry.current?.fingerprint !== fingerprint) retry.current = { fingerprint, id: crypto.randomUUID() };
        const result = await advertisingRequest<CheckoutResult>('checkout', { ...draft, id: retry.current.id, action: 'create' });
        if (result.paid) {
          setMessage('Payment confirmed. Your promotion is scheduled.');
          retry.current = undefined;
          await load();
        } else if (result.approval_url) {
          window.location.assign(result.approval_url);
        }
        return;
      }

      const duration = rate.duration_days * day;
      const { error } = await supabase.from('business_promotions').insert(Array.from({ length: count }, (_, index) => ({
        ...details, owner_user_id: user.id,
        starts_at: new Date(+start + index * duration).toISOString(),
        ends_at: new Date(+start + (index + 1) * duration).toISOString(),
      })));
      if (error) throw error;
      setMessage('Promotion scheduled free of charge.');
      await load();
    } catch (error) {
      const problem = (error as Error).message;
      if (problem.includes('quote expired')) retry.current = undefined;
      setMessage(problem);
    } finally {
      setBusy(false);
    }
  }

  async function completePayment() {
    if (!adId || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await advertisingRequest<CheckoutResult>('checkout', { id: adId, action: 'capture' });
      if (result.paid) {
        setParams({}, { replace: true });
        setMessage('Payment confirmed. Your promotion is scheduled.');
        await load();
      } else if (result.message) setMessage(result.message);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    if (!user) return;
    const { error } = await supabase.from('business_promotions').update({ cancelled: true })
      .eq('id', id).eq('owner_user_id', user.id);
    setMessage(error ? error.message : 'Promotion canceled.');
    await load();
  }

  async function remove(promotion: Promotion) {
    if (!user || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from('business_promotions').delete()
        .eq('id', promotion.id).eq('owner_user_id', user.id).eq('cancelled', true).select('id').maybeSingle();
      if (error || !data) {
        setMessage(error?.message || 'Cancel the promotion before deleting it.');
        return;
      }
      setMessage('Promotion deleted.');
      await load();
    } catch {
      setMessage('The promotion could not be deleted.');
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) return <p>Seller access required.</p>;
  const paymentReturned = Boolean(adId && returned === 'approved');

  return <main className="mx-auto max-w-3xl space-y-4 bg-white p-5 text-slate-900">
    <h1 className="text-2xl font-bold">Promote your business</h1>
    <p>Schedule a local deal or featured placement. Your directory listing and website remain free.</p>
    {paymentReturned && <section className="space-y-2 rounded border p-4">
      <h2 className="font-bold">Finish advertising checkout</h2>
      <p>Complete your PayPal payment to schedule this placement.</p>
      <button type="button" className={buttonClass} disabled={busy} onClick={() => void completePayment()}>
        {busy ? 'Checking PayPal…' : 'Complete payment'}
      </button>
      <Link className="ml-3 underline" to="/business/promotions">Back to promotions</Link>
    </section>}
    {returned === 'cancelled' && <p>PayPal checkout was canceled. You can start a new placement below.</p>}
    {!paymentReturned && <form onSubmit={save} className="space-y-3" onChange={event => {
      const data = new FormData(event.currentTarget);
      setPreview({
        title: String(data.get('title') || ''), description: String(data.get('description') || ''),
        city: String(data.get('city') || ''), state: String(data.get('state') || ''),
        beezio_exclusive: data.has('beezio_exclusive') && data.get('placement') === 'daily_deal',
      });
    }}>
      <label>Placement<select name="placement" className={inputClass} value={kind} onChange={event => setKind(event.target.value as Placement)}>
        <option value="daily_deal">Daily deal</option><option value="featured">Featured placement</option>
      </select></label>
      {rate && <p>Regular rate {advertisingMoney(rate.price_cents)} per {rate.duration_days === 1 ? 'day' : 'week'}.
        {rate.fees_waived ? ' Advertising fee waived.' : ' Pay with PayPal.'}</p>}
      {kind === 'daily_deal' && <label>Consecutive days (up to 30)
        <input className={inputClass} type="number" min="1" max="30" required value={days}
          onChange={event => setDays(Math.max(1, Math.min(30, Math.floor(Number(event.target.value) || 1))))} />
      </label>}
      {rate && <p className="font-semibold">Total {advertisingMoney(rate.fees_waived ? 0 : total)}</p>}
      <label>Product or service (optional)<select className={inputClass} value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">General business promotion</option>{products.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      <label>Deal or business title<input className={inputClass} name="title" required maxLength={150} /></label>
      <label>Offer details<textarea className={inputClass} name="description" maxLength={1000} required={kind === 'daily_deal' && Boolean(preview.beezio_exclusive)} /></label>
      {kind === 'daily_deal' && <label className="flex items-start gap-2">
        <input className="mt-1" type="checkbox" name="beezio_exclusive" />
        <span><strong>Only on Beezio</strong><br />Check this if customers can get this exact offer only through Beezio. Include how to claim it in the offer details.</span>
      </label>}
      <label>City<input className={inputClass} name="city" required maxLength={100} /></label>
      <label>State<input className={inputClass} name="state" required pattern="[A-Za-z]{2}" /></label>
      <label>ZIP<input className={inputClass} name="zip" required pattern="[0-9]{5}" /></label>
      <label>Start (device local time)<input className={inputClass} name="start" type="datetime-local" required /></label>
      <ImageUploader label="Promotion photo" currentImageUrl={photo} onImageUpload={setPhoto} folderPath={`${user?.id}/promotions`} aspectRatio="banner" />
      {preview.title && <section aria-label="Promotion preview" className="rounded-lg border bg-slate-50 p-3">
        <h2 className="mb-2 font-semibold">Preview</h2>
        {photo && <img src={photo} alt="" className="mb-3 aspect-[16/9] w-full max-w-md rounded-lg object-cover" />}
        <p className="font-bold">{preview.title}</p><p>{preview.description}</p><p>{preview.city} {preview.state}</p>
      </section>}
      <button disabled={busy || !rate} className={buttonClass}>
        {rate?.fees_waived ? 'Schedule free promotion' : rate ? 'Continue to PayPal' : 'Loading advertising rates…'}
      </button>
    </form>}
    <p role="status">{message}</p>
    <section aria-labelledby="saved-promotions" className="space-y-2">
      <h2 id="saved-promotions" className="text-lg font-bold">Saved promotions</h2>
      {user?.email && <p className="text-sm">Signed in as {user.email}</p>}
      <BusinessListStatus loading={loading} error={loadError} empty={rows.length === 0 ? 'No promotions saved for this account.' : undefined} reload={load} />
      {rows.map(row => <div key={row.id} className="border-b py-3">
      <strong>{row.title}</strong>{row.beezio_exclusive && <span className="ml-2 text-sm">Only on Beezio</span>}
      <p>{new Date(row.starts_at).toLocaleString()} – {new Date(row.ends_at).toLocaleString()}</p>
      {!row.cancelled && Date.parse(row.starts_at) <= Date.now() && Date.now() < Date.parse(row.ends_at) &&
        <ActivityShareButton path={activityPath('deals', row.id)} title={row.title} />}
      {row.cancelled ? 'Canceled' : <button onClick={() => void cancel(row.id)}>Cancel promotion</button>}
      {row.cancelled && <ConfirmBusinessDeletion name={row.title} busy={busy} onDelete={() => remove(row)} />}
    </div>)}
    </section>
    <Link className="underline" to="/business/products/add">Sell products and services through Beezio</Link>
  </main>;
}
