import { businessGiveawayClaimOpen } from '../../shared/businessGiveawayClaim';
import PromotionMarketPicker from './PromotionMarketPicker';
import { MAX_PROMOTION_TOWN_DAYS, promotionWindows, type PromotionMarket } from '../utils/promotionMarkets';
import { activityPath } from '../../shared/publicBusinessActivity';
import ActivityShareButton from './ActivityShareButton';
import BusinessListStatus from './BusinessListStatus';
import { useOwnedBusinessList } from '../hooks/useOwnedBusinessList';
import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import { Store } from 'lucide-react';
import {supabase} from '../lib/supabase';
import {useAuth} from '../contexts/AuthContextMultiRole';
import ImageUploader from './ImageUploader';
import FeaturedBusinessCards from './FeaturedBusinessCards';
import { useBusinessActivity, type Activity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';
import { getLocalActivity } from '../utils/localActivity';
import { townCityKey } from '../utils/townHomepageMedia';
type Promotion={id:string;product_id:string|null;owner_user_id:string;title:string;description:string;city:string;state:string;zip:string;placement:string;beezio_exclusive:boolean;starts_at:string;ends_at:string;cancelled:boolean};
import { advertisingMoney, advertisingRequest, type AdvertisingRate, type Placement } from '../lib/businessAdvertising';
const fields='id,product_id,owner_user_id,title,description,city,state,zip,placement,starts_at,ends_at,cancelled,beezio_exclusive';
export function useFeaturedBusinesses(
  location: DirectoryLocation | null, stores: PublicStore[], coordinates: ZipCoordinates | null, exactTown = false,
) {
  const { rows } = useBusinessActivity('featured', location?.state);
  const placements = exactTown && location?.city
    ? rows.filter(row => row.state === location.state && townCityKey(row.city) === townCityKey(location.city))
    : location ? getLocalActivity(rows, location, coordinates, rows.length) : rows.filter(row => !row.chamber_home_town_only);
  const storesByOwner = new Map(stores.map(store => [store.businessOwnerId, store]));
  const seen = new Set<string>();
  return placements.flatMap(placement => {
    const store = storesByOwner.get(placement.owner_user_id);
    if (!store?.storePath || seen.has(placement.owner_user_id)) return [];
    seen.add(placement.owner_user_id);
    return [{ store, path: store.storePath }];
  }).slice(0, 4);
}

function FeaturedStorePhoto({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <div className="hm-store-image-placeholder"><Store size={32} aria-hidden="true" /></div>
    : <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

export function LocalPromotions({ featured }: { featured: ReturnType<typeof useFeaturedBusinesses> }) {
  return <FeaturedBusinessCards compactSingle entries={featured.map(({ store, path }) => ({
    id: store.slug, name: store.name, path,
    image: store.image || store.cover ? <FeaturedStorePhoto key={store.image || store.cover} src={store.image || store.cover || ''} /> : undefined,
    caption: store.directory ? `${store.directory.category} · ${store.directory.city}, ${store.directory.state}` : undefined,
  }))} />;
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
  const [giveawayPricing, setGiveawayPricing] = useState<{owner: string; tiers: {prize_cents:number; fee_cents:number}[] } | null>(null);
  const [featuredAccess, setFeaturedAccess] = useState<{ owner: string; allowed: boolean }>();
  const { rows, loading, error: loadError, reload: load } = useOwnedBusinessList<Promotion>(
    allowed ? user?.id : undefined, 'business_promotions', fields, 'starts_at', false,
  );
  const [kind, setKind] = useState<Placement>(() => params.get('placement') === 'featured' ? 'featured' : 'daily_deal');
  const [days, setDays] = useState(1);
  const [markets,setMarkets] = useState<PromotionMarket[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const retry = useRef<{ fingerprint: string; id: string }>();
  const rate = rates.find(item => item.placement === kind);
  const canFeature = Boolean(user?.id && featuredAccess?.owner === user.id && featuredAccess.allowed);
  const included = kind === 'featured';
  const count = kind === 'daily_deal' ? days : 1;
  const total = count * (rate?.price_cents || 0);
  const geoLaunch = kind === 'daily_deal' && rate?.fees_waived === true;
  const geoReady = !geoLaunch || (markets.length > 0 && count * markets.length <= MAX_PROMOTION_TOWN_DAYS);
  const adId = params.get('ad');
  const returned = params.get('paypal');

  useEffect(() => {
    if (!allowed || !user) return;
    supabase.from('products').select('id,title').in('seller_id', [user.id, profile?.id || user.id])
      .eq('is_active', true).order('title').limit(500)
      .then(({ data }) => setProducts(data || []));
    supabase.rpc('my_directory_powerhouse_rights').then(({ data, error }) => {
      setFeaturedAccess({ owner: user.id, allowed: !error && data === true });
    });
    supabase.from('business_promotion_rates').select('placement,price_cents,duration_days,fees_waived')
      .then(({ data, error }) => {
        if (error) setMessage('Advertising rates are temporarily unavailable.');
        else setRates((data || []) as AdvertisingRate[]);
      });
  }, [user?.id, profile?.id, allowed]);

  useEffect(() => {
    setGiveawayPricing(null);
    if (!allowed || !user?.id) return;
    let canceled = false;
    const owner = user.id;
    void supabase.auth.getSession().then(async ({data}) => {
      if (!data.session?.access_token) return;
      const response = await fetch('/.netlify/functions/giveaway-sponsor-pricing', {
        headers: {Authorization: 'Bearer ' + data.session.access_token}, cache: 'no-store',
      });
      if (!response.ok) return;
      const result = await response.json();
      if (!canceled && Array.isArray(result.tiers)) setGiveawayPricing({owner, tiers: result.tiers});
    }).catch(() => {});
    return () => {canceled = true;};
  }, [allowed, user?.id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !allowed || busy || !rate || !geoReady || (included && !canFeature)) return;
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
      if (!included && !rate.fees_waived) {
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
      const windows = promotionWindows(geoLaunch ? markets : [{ key: 'single', city: details.city, state: details.state, zip: details.zip }], +start, count, duration);
      const { error } = await supabase.from('business_promotions').insert(windows.map(window => ({
        ...details, ...window, owner_user_id: user.id,
      })));
      if (error) throw error;
      setMessage(included ? 'Featured placement scheduled with your membership.' : `Promotion scheduled in ${markets.length} town${markets.length===1?'':'s'} free of charge.`);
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
    <h1 className="text-2xl font-bold">Promote your business</h1>{import.meta.env.VITE_BEEZIO_B2B_DEPLOY_ENABLED === 'true' && <p>
      On a new Beezio business plan? <Link to="/join-business" className="underline">Use your plan dashboard to schedule a Daily Deal or boost.</Link>
    </p>}
    <p>Schedule a local deal. Businesses with an approved claim and active Growth or Dominance can schedule Featured placements and are eligible for the automatic Daily Deal Spotlight. Your basic directory listing and website remain free.</p>
    {import.meta.env.VITE_BEEZIO_CHAMBER_PARTNERSHIPS === 'true' && <section className="space-y-2 rounded border p-4"><h2 className="font-bold">Chamber member welcome benefits</h2><p>Verified members of partner chambers can request their free home-town placements.</p><Link to="/chamber-partnerships" className="underline">Manage chamber benefits</Link></section>}
    <section className="space-y-2 rounded border p-4" aria-label="Sponsored giveaways">
      <h2 className="font-bold">Sponsored giveaways</h2>
      {businessGiveawayClaimOpen() ? <p>Open to every business in every town: claim free promotion by January 31, 2027 (Central time) and provide a gift card of $25 or more. Your giveaway can end later.</p> : <p>The free claim window closed January 31.</p>}
      {giveawayPricing && giveawayPricing.owner === user?.id ? <ul>{giveawayPricing.tiers.map(tier => <li key={tier.prize_cents}>{advertisingMoney(tier.prize_cents)} prize: {advertisingMoney(tier.fee_cents)} advertising fee after the launch offer.</li>)}</ul> : <p>Contact Beezio for current business-only pricing.</p>}
      <p>Giveaway promotion only; no premium placement or guaranteed traffic. Paid checkout is not yet available.</p>
      <Link className="bz-button bz-button-gold" to="/business/community#business-giveaway">{businessGiveawayClaimOpen() ? 'Claim free giveaway spot' : 'View your giveaway request'}</Link>
    </section>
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
        <option value="daily_deal">Daily deal</option><option value="featured" disabled={!canFeature}>Featured placement (Growth or Dominance)</option>
      </select></label>
      {rate && included && <p>Included with your membership, with no separate placement charge.</p>}
      {rate && !included && (rate.fees_waived
        ? <p>No charge to schedule this Daily Deal.</p>
        : <p>{advertisingMoney(rate.price_cents)} per {rate.duration_days === 1 ? 'day' : 'week'}. Pay with PayPal.</p>)}
      {kind === 'daily_deal' && <label>Consecutive days (up to 30)
        <input className={inputClass} type="number" min="1" max="30" required value={days}
          onChange={event => setDays(Math.max(1, Math.min(30, Math.floor(Number(event.target.value) || 1))))} />
      </label>}
      {rate && <p className="font-semibold">Total {advertisingMoney(included || rate.fees_waived ? 0 : total)}</p>}
      <label>Product or service (optional)<select className={inputClass} value={selected} onChange={event => setSelected(event.target.value)}>
        <option value="">General business promotion</option>{products.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      <label>Deal or business title<input className={inputClass} name="title" required maxLength={150} /></label>
      <label>Offer details<textarea className={inputClass} name="description" maxLength={1000} required={kind === 'daily_deal' && Boolean(preview.beezio_exclusive)} /></label>
      {kind === 'daily_deal' && <label className="flex items-start gap-2">
        <input className="mt-1" type="checkbox" name="beezio_exclusive" />
        <span><strong>Only on Beezio</strong><br />Check this if customers can get this exact offer only through Beezio. Include how to claim it in the offer details.</span>
      </label>}
      {geoLaunch ? <>
        <PromotionMarketPicker value={markets} onChange={setMarkets} />
        {count * markets.length > MAX_PROMOTION_TOWN_DAYS && <p role="alert">Select fewer towns or days (maximum 100 town-days).</p>}
      </> : <>
        <label>City<input className={inputClass} name="city" defaultValue={(params.get('city') || '').trim().slice(0, 100)} required maxLength={100} /></label>
        <label>State<input className={inputClass} name="state" defaultValue={/^[a-z]{2}$/i.test(params.get('state') || '') ? params.get('state')!.toUpperCase() : ''} required pattern="[A-Za-z]{2}" /></label>
        <label>ZIP<input className={inputClass} name="zip" required pattern="[0-9]{5}" /></label>
      </>}
      <label>Start (device local time)<input className={inputClass} name="start" type="datetime-local" required /></label>
      <ImageUploader label="Promotion photo" currentImageUrl={photo} onImageUpload={setPhoto} folderPath={`${user?.id}/promotions`} aspectRatio="banner" />
      {preview.title && <section aria-label="Promotion preview" className="rounded-lg border bg-slate-50 p-3">
        <h2 className="mb-2 font-semibold">Preview</h2>
        {photo && <img src={photo} alt="" className="mb-3 aspect-[16/9] w-full max-w-md rounded-lg object-cover" />}
        <p className="font-bold">{preview.title}</p><p>{preview.description}</p><p>{geoLaunch ? markets.map(town=>`${town.city}, ${town.state}`).join(' · ') : `${preview.city || ''} ${preview.state || ''}`}</p>
      </section>}
      <button disabled={busy || !rate || !geoReady || (included && !canFeature)} className={buttonClass}>
        {included ? 'Schedule included Featured placement' : rate?.fees_waived ? 'Schedule free promotion' : rate ? 'Continue to PayPal' : 'Loading advertising rates…'}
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
