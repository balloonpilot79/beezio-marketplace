import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';
import {useEffect,useState,type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {supabase} from '../lib/supabase';
import {useAuth} from '../contexts/AuthContextMultiRole';
import ImageUploader from './ImageUploader';
import { ArrowRight, Store } from 'lucide-react';
import { useBusinessActivity, type Activity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';
import { getLocalActivity } from '../utils/localActivity';
type Promotion={id:string;product_id:string|null;owner_user_id:string;title:string;description:string;city:string;state:string;zip:string;placement:string;starts_at:string;ends_at:string;cancelled:boolean};
type Rate={placement:string;price_cents:number;duration_days:number;fees_waived:boolean};
const fields='id,product_id,owner_user_id,title,description,city,state,zip,placement,starts_at,ends_at,cancelled';
export function LocalPromotions({ location, stores, coordinates }: {
  location: DirectoryLocation | null; stores: PublicStore[]; coordinates: ZipCoordinates | null;
}) {
  const { rows } = useBusinessActivity('featured', location?.state);
  const placements = location ? getLocalActivity(rows, location, coordinates, rows.length) : rows;
  const storesByOwner = new Map(stores.map(store => [store.businessOwnerId, store]));
  const seen = new Set<string>();
  const featured = placements.flatMap(placement => {
    const store = storesByOwner.get(placement.owner_user_id);
    if (!store?.storePath || seen.has(placement.owner_user_id)) return [];
    seen.add(placement.owner_user_id);
    return [{ store, path: store.storePath }];
  }).slice(0, 4);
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

function offsetCalendarDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next.toISOString();
}

export default function BusinessPromotions(){const {user,profile,hasRole}=useAuth();const allowed=hasRole('seller')||hasRole('admin');const [products,setProducts]=useState<{id:string;title:string}[]>([]);const [selected,setSelected]=useState('');const [photo,setPhoto]=useState('');const [preview,setPreview]=useState<Partial<Activity>>({});const [rates,setRates]=useState<Rate[]>([]);const [rows,setRows]=useState<Promotion[]>([]);const [kind,setKind]=useState('daily_deal');const [days,setDays]=useState(1);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const rate=rates.find(r=>r.placement===kind);async function load(){if(!user)return;const {data,error}=await supabase.from('business_promotions').select(fields).eq('owner_user_id',user.id).order('starts_at',{ascending:false});if(error)setMessage(error.message);else setRows((data||[]) as Promotion[])}useEffect(()=>{setRows([]);if(allowed&&user){void load();supabase.from('products').select('id,title').in('seller_id',[user.id, profile?.id || user.id]).eq('is_active',true).order('title').limit(500).then(({data})=>setProducts(data||[]));supabase.from('business_promotion_rates').select('placement,price_cents,duration_days,fees_waived').then(({data})=>setRates((data||[]) as Rate[]))}},[user?.id,allowed]);async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!user||!allowed||busy||!rate?.fees_waived)return;const f=new FormData(e.currentTarget);const v=(k:string)=>String(f.get(k)||'').trim();const start=new Date(v('start'));if(!Number.isFinite(+start)){setMessage('Choose a valid start time');return}setBusy(true);try{const {error}=await supabase.from('business_promotions').insert(Array.from({length:kind==='daily_deal'?days:1},(_,i)=>({owner_user_id:user.id,placement:kind,product_id:selected||null,title:v('title'),description:v('description'),city:v('city'),state:v('state').toUpperCase(),zip:v('zip'),image_url:photo||null,starts_at:offsetCalendarDays(start,i),ends_at:offsetCalendarDays(start,i+rate.duration_days)})));setMessage(error?error.message:'Promotion scheduled. No charge.');if(!error)await load()}finally{setBusy(false)}}async function cancel(id:string){if(!user)return;const {error}=await supabase.from('business_promotions').update({cancelled:true}).eq('id',id).eq('owner_user_id',user.id);setMessage(error?error.message:'Promotion canceled');await load()}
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
  } finally { setBusy(false); }
}
if(!allowed)return <p>Seller access required.</p>;const cls='block w-full rounded border p-2 text-slate-900';return <main className="mx-auto max-w-3xl space-y-4 bg-white p-5 text-slate-900"><h1 className="text-2xl font-bold">Promote your business</h1><p>Schedule a local deal or featured placement. Your directory listing and website remain free.</p><form onSubmit={save} className="space-y-3" onChange={event=>{const data=new FormData(event.currentTarget);setPreview({title:String(data.get('title')||''),description:String(data.get('description')||''),city:String(data.get('city')||''),state:String(data.get('state')||'')});}}><label>Placement<select className={cls} value={kind} onChange={e=>setKind(e.target.value)}><option value="daily_deal">Daily deal</option><option value="featured">Featured placement</option></select></label>{rate&&<p>Regular rate: ${(rate.price_cents/100).toFixed(2)} / {rate.duration_days} day(s). {rate.fees_waived?'Currently free.':'Paid booking not available yet.'}</p>}{kind==='daily_deal'&&<label>Consecutive days (up to 30)<input className={cls} type="number" min="1" max="30" required value={days} onChange={e=>setDays(Math.max(1,Math.min(30,Math.floor(Number(e.target.value)||1))))}/><span>Regular total: ${(days*(rate?.price_cents||0)/100).toFixed(2)}; currently {rate?.fees_waived?'free':'paid checkout unavailable'}</span></label>}<label>Product or service (optional)<select className={cls} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">General business promotion</option>{products.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label><label>Deal or business title<input className={cls} name="title" required maxLength={150}/></label><label>Offer details<textarea className={cls} name="description" maxLength={1000}/></label><label>City<input className={cls} name="city" required/></label><label>State<input className={cls} name="state" required pattern="[A-Za-z]{2}"/></label><label>ZIP<input className={cls} name="zip" required pattern="[0-9]{5}"/></label><label>Start (device local time)<input className={cls} name="start" type="datetime-local" required/></label><ImageUploader label="Promotion photo" currentImageUrl={photo} onImageUpload={setPhoto} folderPath={`${user?.id}/promotions`} aspectRatio="banner" />
{preview.title && <section aria-label="Promotion preview" className="rounded-lg border bg-slate-50 p-3">
  <h2 className="mb-2 font-semibold">Preview</h2>{photo && <img src={photo} alt="" className="mb-3 aspect-[16/9] w-full max-w-md rounded-lg object-cover"/>}
  <p className="font-bold">{preview.title}</p><p>{preview.description}</p><p>{preview.city} {preview.state}</p>
</section>}<button disabled={busy||!rate?.fees_waived} className="rounded bg-yellow-400 p-3 font-bold disabled:opacity-50">Schedule free promotion</button></form><p role="status">{message}</p>{rows.map(r=><div key={r.id} className="border-b py-3"><strong>{r.title}</strong><p>{new Date(r.starts_at).toLocaleString()} – {new Date(r.ends_at).toLocaleString()}</p>{r.cancelled?'Canceled':<button onClick={()=>void cancel(r.id)}>Cancel promotion</button>}{r.cancelled&&<ConfirmBusinessDeletion name={r.title} busy={busy} onDelete={() => remove(r)} />}</div>)}<Link className="underline" to="/business/products/add">Sell products and services through Beezio</Link></main>}
