import { isCurrentStoreMenuItem } from '../../shared/storeBannerPolicy';
import BusinessListStatus from './BusinessListStatus';
import { useOwnedBusinessList } from '../hooks/useOwnedBusinessList';
import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';
import {useEffect,useState,type FormEvent} from 'react';
import ImageUploader from './ImageUploader';
import { publicActivityPhoto } from '../utils/localActivity';
import {Link} from 'react-router-dom';
import {supabase} from '../lib/supabase';
import {useAuth} from '../contexts/AuthContextMultiRole';
type Item={id:string;name:string;category:string;description:string;price_cents:number|null;published:boolean;image_url:string|null};
const fields='id,name,category,description,price_cents,published,image_url';
export function PublicBusinessMenu({ownerId,externalMenuUrl}:{ownerId:string;externalMenuUrl?:string|null}){const [items,setItems]=useState<Item[]>([]);useEffect(()=>{let active=true;setItems([]);supabase.from('business_menu_items').select(fields).eq('owner_user_id',ownerId).eq('published',true).order('category').order('name').then(({data})=>{if(active)setItems(((data||[]) as Item[]).filter(isCurrentStoreMenuItem))});return()=>{active=false}},[ownerId]);if(!items.length&&!externalMenuUrl)return null;return <section id="store-menu" className="scroll-mt-28 rounded-xl bg-white p-5 text-slate-900"><h2 className="text-xl font-bold">Menu</h2>{externalMenuUrl&&<aside className="my-3 rounded-xl border border-amber-200 bg-amber-50 p-3"><a className="font-bold underline text-slate-900" href={externalMenuUrl} target="_blank" rel="noopener noreferrer">See current full external menu ↗</a><p className="text-sm text-slate-700">Menu, prices and availability may differ by ordering channel. No Beezio checkout required.</p></aside>}{Array.from(new Set(items.map(i=>i.category))).map(c=><div key={c} className="mt-4"><h3 className="font-bold">{c}</h3>{items.filter(i=>i.category===c).map(i=><div key={i.id} className="border-b py-2">{publicActivityPhoto(i.image_url) && <img src={publicActivityPhoto(i.image_url)} alt={i.name} loading="lazy" className="mb-2 h-20 w-20 rounded object-cover"/>}<div className="flex justify-between gap-2"><strong>{i.name}</strong>{i.price_cents!==null&&<span>{(i.price_cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'})}</span>}</div><p className="text-sm">{i.description}</p></div>)}</div>)}</section>}
export default function ManageMenu(){const {user,hasRole}=useAuth();const allowed=hasRole('seller')||hasRole('admin');const {rows:items,loading,error,reload:load}=useOwnedBusinessList<Item>(allowed?user?.id:undefined,'business_menu_items',fields,'category');const [edit,setEdit]=useState<Item|null>(null);const [photo,setPhoto]=useState('');const [notice,setNotice]=useState('');const [busy,setBusy]=useState(false);async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!user||busy||!allowed)return;const form=e.currentTarget;const f=new FormData(form);const price=String(f.get('price')||'').trim();const payload={name:String(f.get('name')||'').trim(),category:String(f.get('category')||'Menu').trim(),description:String(f.get('description')||''),price_cents:price===''?null:Math.round(Number(price)*100),published:f.get('published')==='on',image_url:photo||null};setBusy(true);try{const {error}=await(edit?supabase.from('business_menu_items').update(payload).eq('id',edit.id).eq('owner_user_id',user.id):supabase.from('business_menu_items').insert({...payload,owner_user_id:user.id}));if(error)setNotice(error.message);else{setEdit(null);setPhoto('');form.reset();setNotice('Menu item saved');await load()}}finally{setBusy(false)}}
async function remove(item: Item) {
  if (!user || busy) return;
  setBusy(true);
  try {
    const { data, error } = await supabase.from('business_menu_items').delete()
      .eq('id', item.id).eq('owner_user_id', user.id).select('id').maybeSingle();
    if (error || !data) {
      setNotice(error?.message || 'The menu item could not be deleted.');
      return;
    }
    if (edit?.id === item.id) { setEdit(null); setPhoto(''); }
    setNotice('Menu item deleted.');
    await load();
  } catch {
    setNotice('The menu item could not be deleted.');
  } finally { setBusy(false); }
}
if(!allowed)return <p>Seller access is required.</p>;const cls='block w-full rounded border p-2 text-slate-900';return <main className="mx-auto max-w-3xl space-y-4 bg-white p-5 text-slate-900"><h1 className="text-2xl font-bold">Free digital menu</h1><p>Display your menu without requiring online ordering. To sell food through Beezio, create a restaurant pickup offer.</p><Link className="underline" to="/business/products/add?offer=restaurant-pickup">Create an orderable restaurant offer</Link><form key={edit?.id||'new'} onSubmit={save} className="space-y-3"><label>Item name<input className={cls} name="name" required maxLength={150} defaultValue={edit?.name}/></label><label>Menu section<input className={cls} name="category" required maxLength={100} defaultValue={edit?.category||'Menu'}/></label><label>Description<textarea className={cls} name="description" maxLength={2000} defaultValue={edit?.description}/></label><label>Price (optional)<input className={cls} name="price" type="number" min="0" step=".01" defaultValue={edit?.price_cents==null?'':edit.price_cents/100}/></label><ImageUploader label="Menu item photo" currentImageUrl={photo} onImageUpload={setPhoto} folderPath={`${user?.id}/menu`} aspectRatio="product" /><label className="block"><input type="checkbox" name="published" defaultChecked={edit?.published??true}/> Show on my public menu</label><button disabled={busy} className="rounded bg-yellow-400 p-2 font-bold">Save menu item</button>{edit&&<button type="button" onClick={()=>{setEdit(null);setPhoto('');}}>Cancel edit</button>}</form><p role="status">{notice}</p><section aria-labelledby="saved-menu-items" className="space-y-2">
<h2 id="saved-menu-items" className="text-lg font-bold">Saved menu items</h2>
{user?.email&&<p className="text-sm">Signed in as {user.email}</p>}
<BusinessListStatus loading={loading} error={error} empty={items.length===0?'No menu items saved for this account.':undefined} reload={load}/>{items.map(i=><div key={i.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-2"><span>{i.name} · {i.published?'Published':'Draft'}</span><button onClick={()=>{setEdit(i);setPhoto(i.image_url||'');}}>Edit</button><ConfirmBusinessDeletion name={i.name} busy={busy} onDelete={() => remove(i)} /></div>)}</section><Link to="/store-builder">Back to website builder</Link></main>}
