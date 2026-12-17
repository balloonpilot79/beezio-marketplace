import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { sourcedTownCategories, sourcedHttps, sourcedPrice, type SourcedTownListing } from '../../shared/sourcedTownListings';
import { buttonClass, cardClass, inputClass, readForm } from './classifiedForms';

type AdminRow = SourcedTownListing & {town:string;state:string;published:boolean;expires_on:string};
type ReviewRow = {id:string;listing_id:string;requester_id:string;kind:string;note:string;created_at:string};
const today = () => new Date().toISOString().slice(0,10);
const empty = 'new';

export default function SourcedTownListingsAdmin() {
  const [rows,setRows] = useState<AdminRow[]>([]);
  const [requests,setRequests] = useState<ReviewRow[]>([]);
  const [loaded,setLoaded] = useState(false);
  const [townFilter,setTownFilter] = useState('');
  const [stateFilter,setStateFilter] = useState('');
  const [editor,setEditor] = useState<AdminRow|'new'>();
  const [deleteConfirm,setDeleteConfirm] = useState('');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [category,setCategory] = useState<AdminRow['category']>('homes');

  async function refresh(filterTown = townFilter, filterState = stateFilter) {
    let query = supabase.from('sourced_town_listings').select('*').order('created_at',{ascending:false}).limit(100);
    if (filterTown.trim()) query = query.ilike('town',filterTown.trim().replace(/[%_]/g,''));
    if (filterState.trim()) query = query.eq('state',filterState.trim().toUpperCase());
    const [cards,review] = await Promise.all([query,supabase.from('sourced_town_listing_requests').select('*')
      .eq('resolved',false).order('created_at',{ascending:false}).limit(100)]);
    const failure = cards.error || review.error;
    if (failure) { setError(failure.message); return; }
    setRows(cards.data || []); setRequests(review.data || []); setLoaded(true); setError('');
  }
  async function act(op: () => PromiseLike<{error:{message:string}|null}>, success:string, after?:()=>void) {
    if (busy) return;
    setBusy(true);setError('');setNotice('');
    try {
      const {error:failure} = await op();
      if (failure) setError(failure.message);
      else {after?.();setNotice(success);await refresh();}
    } catch {setError('Could not save this change. Please try again.');}
    finally {setBusy(false);}
  }
  const row = editor && editor !== empty ? editor : undefined;
  function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, f = readForm(form);
    const source = sourcedHttps(f('source_url'));
    if (!source) {setError('Use a direct HTTPS source link.');return;}
    const photo = f('photo_url'), rights = sourcedHttps(f('photo_rights_url'));
    if (photo && (!rights || !f('photo_credit') || f('rights_checked') !== 'on')) {
      setError('Add verified reuse rights and attribution, or leave the photo blank.');return;
    }
    const number = (name:string) => f(name) === '' ? null : Number(f(name));
    const price = number('price');
    if (price !== null && !f('price_unit')) {setError('Choose how the source quotes the price.');return;}
    const payload = {
      town:f('town'),state:f('state').toUpperCase(),category,title:f('title'),
      price_cents:price === null ? null : Math.round(price*100),price_unit:price === null ? null : f('price_unit'),
      beds:number('beds'),baths:number('baths'),model_year:number('model_year'),make:f('make') || null,model:f('model') || null,
      source_name:f('source_name'),source_url:source,checked_on:f('checked_on'),
      photo_url:photo || null,photo_credit:photo ? f('photo_credit') : null,photo_rights_url:photo ? rights : null,
      published:(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish',
    };
    void act(() => row ? supabase.from('sourced_town_listings').update(payload).eq('id',row.id).select('id').single()
      : supabase.from('sourced_town_listings').insert(payload).select('id').single(),
      payload.published ? 'Local listing published.' : 'Draft saved. It is not public.', () => setEditor(undefined));
  }
  function select(item:AdminRow|'new') { setCategory(typeof item === 'string' ? 'homes' : item.category);setEditor(item);setError('');setNotice(''); }
  return <details className={cardClass} onToggle={event => {if (event.currentTarget.open && !loaded) void refresh();}}>
    <summary className="cursor-pointer text-lg font-bold">Sourced town cards</summary>
    <p className="text-sm">Record a real listing from its original source. Keep drafts private until checked. Live cards come down 14 days after the date checked. A claim request does not transfer ownership.</p>
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    <form className="flex flex-wrap gap-2" onSubmit={event => {event.preventDefault();void refresh();}}>
      <label>Filter by town <input className={inputClass} value={townFilter} onChange={e=>setTownFilter(e.target.value)}/></label>
      <label>State <input className={inputClass} maxLength={2} value={stateFilter} onChange={e=>setStateFilter(e.target.value)}/></label>
      <button className={buttonClass}>Find cards</button>
      <button type="button" className={buttonClass} onClick={()=>select(empty)}>New local listing</button>
    </form>
    {editor && <form key={row?.id || empty} onSubmit={save} className="grid gap-3 rounded border p-3 sm:grid-cols-2">
      <label>Town<input name="town" required maxLength={100} className={inputClass} defaultValue={row?.town || townFilter}/></label>
      <label>State<input name="state" required maxLength={2} pattern="[A-Za-z]{2}" className={inputClass} defaultValue={row?.state || stateFilter}/></label>
      <label>Category<select name="category" className={inputClass} value={category} onChange={e=>setCategory(e.target.value as AdminRow['category'])}>
        {Object.entries(sourcedTownCategories).map(([id,label])=><option value={id} key={id}>{label}</option>)}
      </select></label>
      <label>Title<input name="title" required minLength={3} maxLength={160} className={inputClass} defaultValue={row?.title}/></label>
      <label>Price only if shown ($)<input name="price" type="number" step="0.01" min={0} max="21474836.47" className={inputClass} defaultValue={row?.price_cents == null ? '' : row.price_cents / 100}/></label>
      <label>Price basis<select name="price_unit" className={inputClass} defaultValue={row?.price_unit || ''}>
        <option value="">No price shown</option>{['total','per month','per night','per week'].map(p=><option value={p} key={p}>{p}</option>)}
      </select></label>
      {(category === 'homes' || category === 'rentals') && <>
        <label>Beds<input name="beds" type="number" min={0} max={100} className={inputClass} defaultValue={row?.beds ?? ''}/></label>
        <label>Baths<input name="baths" type="number" min={0} max={100} step="0.1" className={inputClass} defaultValue={row?.baths ?? ''}/></label>
      </>}
      {category === 'vehicles' && <>
        <label>Year<input name="model_year" type="number" min={1886} max={new Date().getFullYear()+2} className={inputClass} defaultValue={row?.model_year ?? ''}/></label>
        <label>Make<input name="make" maxLength={80} className={inputClass} defaultValue={row?.make ?? ''}/></label>
        <label>Model<input name="model" maxLength={80} className={inputClass} defaultValue={row?.model ?? ''}/></label>
      </>}
      <label>Source name<input name="source_name" required minLength={2} maxLength={100} className={inputClass} defaultValue={row?.source_name}/></label>
      <label>Direct source URL<input name="source_url" required type="url" maxLength={1500} className={inputClass} defaultValue={row?.source_url}/></label>
      <label>Date checked<input name="checked_on" required type="date" max={today()} className={inputClass} defaultValue={row?.checked_on || today()}/></label>
      <label>Approved photo URL (optional)<input name="photo_url" maxLength={1500} className={inputClass} defaultValue={row?.photo_url || ''}/></label>
      <label>Photo credit<input name="photo_credit" maxLength={250} className={inputClass} defaultValue={row?.photo_credit || ''}/></label>
      <label>Photo license or public permission URL<input name="photo_rights_url" type="url" maxLength={1500} className={inputClass} defaultValue={row?.photo_rights_url || ''}/></label>
      <label className="sm:col-span-2"><input name="rights_checked" type="checkbox"/> I verified the photo may be reused here, if a photo is attached.</label>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className={buttonClass} value="draft" disabled={busy}>Save private draft</button>
        <button className={buttonClass + ' bg-amber-400'} value="publish" disabled={busy}>{row?.published ? 'Save live changes' : 'Publish reviewed listing'}</button>
        <button className={buttonClass} type="button" onClick={()=>setEditor(undefined)}>Cancel</button>
      </div>
    </form>}
    {rows.map(item => <article className="border-t py-2" key={item.id}>
      <h3 className="font-semibold">{item.title}</h3>
      <p>{item.town}, {item.state} · {sourcedTownCategories[item.category]} · {item.published ? item.expires_on <= today() ? 'Expired' : 'Live' : 'Draft'}{sourcedPrice(item) ? ' · ' + sourcedPrice(item) : ''}</p>
      <p><a className="underline" href={sourcedHttps(item.source_url)} target="_blank" rel="noreferrer">Check source</a> · expires {item.expires_on}</p>
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} onClick={()=>select(item)}>Edit or recheck</button>
        {item.published && <button className={buttonClass} disabled={busy} onClick={()=>void act(()=>supabase.from('sourced_town_listings').update({published:false}).eq('id',item.id).select('id').single(),'Listing removed from public pages.')}>Unpublish</button>}
        {deleteConfirm === item.id ? <>
          <button className={buttonClass} disabled={busy} onClick={()=>void act(()=>supabase.from('sourced_town_listings').delete().eq('id',item.id).select('id').single(),'Listing deleted.',()=>setDeleteConfirm(''))}>Confirm delete {item.title}</button>
          <button className={buttonClass} onClick={()=>setDeleteConfirm('')}>Keep listing</button>
        </> : <button className={buttonClass} onClick={()=>setDeleteConfirm(item.id)}>Delete</button>}
      </div>
    </article>)}
    <h3 className="font-bold">Open claim and removal requests</h3>
    {loaded && requests.length === 0 && <p>No open requests.</p>}
    {requests.map(request=><article className="border-t py-2" key={request.id}>
      <p><strong>{request.kind === 'claim' ? 'Claim request' : 'Removal request'}</strong> · {rows.find(r=>r.id===request.listing_id)?.title || request.listing_id}</p>
      <p className="whitespace-pre-wrap">{request.note}</p>
      <p className="text-sm">Requester account: {request.requester_id}</p>
      <button className={buttonClass} disabled={busy} onClick={()=>void act(()=>supabase.from('sourced_town_listing_requests').update({resolved:true}).eq('id',request.id).select('id').single(),'Request resolved. No ownership was transferred.')}>Mark reviewed</button>
    </article>)}
  </details>;
}
