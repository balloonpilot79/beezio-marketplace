import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useShoppingArea } from '../hooks/useShoppingArea';
import type { DirectoryLocation } from '../utils/directoryLocation';

type EventRow = { id: string; title: string; description: string; venue: string; city: string; state: string; zip: string; starts_at: string; ends_at: string; image_url: string | null; status: string };
const fields = 'id,title,description,venue,city,state,zip,starts_at,ends_at,image_url,status';
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
function EventCards({ events }: { events: EventRow[] }) {
 return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{events.map(e => <article key={e.id} className="rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
 {e.image_url && <img src={e.image_url} alt="" loading="lazy" className="mb-3 h-32 w-full rounded-lg object-cover" />}
 <h3 className="font-bold">{e.title}</h3><p>{new Date(e.starts_at).toLocaleString()}</p><p>{e.venue} · {e.city}, {e.state}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm">{e.description}</p></article>)}</div>;
}
export function EventDiscovery({ location, full = false }: { location: DirectoryLocation | null; full?: boolean }) {
 const [statewide,setStatewide] = useState(false);
 const [events,setEvents] = useState<EventRow[]>([]);
 const [status,setStatus] = useState('loading');
 useEffect(() => {
  let active = true; setEvents([]); setStatus('loading');
  if (!location?.state) {setStatus('location'); return;}
  let q = supabase.from('business_events').select(fields).eq('status','published').gt('ends_at',new Date().toISOString()).eq('state',location.state).order('starts_at').limit(full?100:4);
  if (!statewide && location.city) q=q.ilike('city',location.city.replace(/[%_]/g,''));
  else if (!statewide && location.zip) q=q.eq('zip',location.zip);
  q.then(({data,error})=>{if(active){setEvents((data||[]) as EventRow[]);setStatus(error?'error':'ready');}});
  return ()=>{active=false;};
 },[location?.state,location?.city,location?.zip,statewide,full]);
 return <section className="hm-shop"><div className="hm-section-heading"><h2>Upcoming events</h2>{!full && <Link className="hm-all-link" to="/events">See more</Link>}</div>
 {full && <div className="my-3 flex gap-3"><button type="button" onClick={()=>setStatewide(false)} aria-pressed={!statewide}>Local</button><button type="button" onClick={()=>setStatewide(true)} aria-pressed={statewide}>Statewide</button></div>}
 {status==='loading'?<p>Loading events…</p>:status==='error'?<p>Events are temporarily unavailable.</p>:status==='location'?<p>Choose your shopping location on the <Link to="/">homepage</Link> to discover events.</p>:events.length?<EventCards events={events}/>:<p>No upcoming events in this area yet. Check back soon.</p>}
 {full && <Link className="mt-4 inline-block underline" to="/business/events">Business owners: manage events</Link>}</section>;
}
export function EventsPage(){const [params]=useSearchParams();const {user,profile,loading}=useAuth();const location=useShoppingArea(params,user?profile:null,loading);return <main className="mx-auto max-w-6xl p-4"><EventDiscovery location={location} full/></main>;}
export function ManageEventsPage(){
 const {user,hasRole}=useAuth();const allowed=hasRole('seller')||hasRole('admin');
 const [events,setEvents]=useState<EventRow[]>([]);const [editing,setEditing]=useState<EventRow|null>(null);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 const load=async()=>{if(!user)return;const {data,error}=await supabase.from('business_events').select(fields).eq('owner_user_id',user.id).order('starts_at');if(error)setMessage(error.message);else setEvents((data||[]) as EventRow[]);};
 useEffect(()=>{setEvents([]);if(allowed)void load();},[user?.id,allowed]);
 const localDate=(v:string)=>{const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!user||!allowed||busy)return;const f=new FormData(e.currentTarget);const val=(k:string)=>String(f.get(k)||'').trim();const start=new Date(val('starts_at')),end=new Date(val('ends_at'));if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start){setMessage('End time must be after start time.');return;}const payload={title:val('title'),description:val('description'),venue:val('venue'),city:val('city'),state:val('state').toUpperCase(),zip:val('zip'),starts_at:start.toISOString(),ends_at:end.toISOString(),image_url:val('image_url')||null,status:val('status')};setBusy(true);try{const q=editing?supabase.from('business_events').update(payload).eq('id',editing.id).eq('owner_user_id',user.id):supabase.from('business_events').insert({...payload,owner_user_id:user.id});const {error}=await q;if(error){setMessage(error.message);return;}setEditing(null);setMessage('Event saved.');await load();}finally{setBusy(false);}}
 async function cancel(id:string){if(!user)return;const {error}=await supabase.from('business_events').update({status:'cancelled'}).eq('id',id).eq('owner_user_id',user.id);setMessage(error?error.message:'Event canceled.');await load();}
 if(!allowed)return <main className="p-6">An active seller account is required to publish events.</main>;
 return <main className="mx-auto max-w-3xl space-y-4 p-4 text-slate-900"><h1 className="text-2xl font-bold">Manage business events</h1><p>Publish events for free. Enter times in your device’s local time zone.</p><form key={editing?.id||'new'} onSubmit={save} className="space-y-3 rounded-xl bg-white p-4">
 {(['title','venue','city','state','zip','image_url'] as const).map(k=><label key={k} className="block">{({title:'Event name',venue:'Public venue / address',city:'City',state:'State (two letters)',zip:'ZIP code',image_url:'Photo URL (optional)'})[k]}<input className={inputClass} name={k} defaultValue={editing?.[k]||''} required={k!=='image_url'} type={k==='image_url'?'url':'text'} pattern={k==='state'?'[A-Za-z]{2}':k==='zip'?'[0-9]{5}':undefined}/></label>)}
 <label className="block">Description<textarea className={inputClass} name="description" maxLength={4000} defaultValue={editing?.description||''}/></label>
 {(['starts_at','ends_at'] as const).map(k=><label key={k} className="block">{k==='starts_at'?'Starts':'Ends'}<input className={inputClass} name={k} type="datetime-local" required defaultValue={editing?localDate(editing[k]):''}/></label>)}
 <label className="block">Status<select className={inputClass} name="status" defaultValue={editing?.status||'draft'}><option value="draft">Draft</option><option value="published">Published</option><option value="cancelled">Canceled</option></select></label>
 <button disabled={busy} className="rounded-lg bg-yellow-400 px-4 py-2 font-bold">{busy?'Saving…':'Save event'}</button>{editing&&<button type="button" onClick={()=>setEditing(null)} className="ml-3">Stop editing</button>}</form>
 <p role="status">{message}</p>{events.map(e=><div key={e.id} className="rounded-lg border bg-white p-3"><strong>{e.title}</strong> · {e.status}<div className="flex gap-4"><button onClick={()=>setEditing(e)}>Edit</button>{e.status!=='cancelled'&&<button onClick={()=>void cancel(e.id)}>Cancel event</button>}</div></div>)}<Link to="/events">View public events</Link></main>;
}
