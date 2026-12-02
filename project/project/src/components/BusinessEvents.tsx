import FollowBusinessButton from './FollowBusinessButton';
import BusinessListStatus from './BusinessListStatus';
import '../styles/business-events.css';
import { useOwnedBusinessList } from '../hooks/useOwnedBusinessList';
import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { activityPath, type PublicActivity } from '../../shared/publicBusinessActivity';
import ActivityShareButton from './ActivityShareButton';
import PublicLayout from './layout/PublicLayout';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useShoppingArea } from '../hooks/useShoppingArea';
import BusinessActivityCards from './BusinessActivityCards';
import ImageUploader from './ImageUploader';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores, type PublicStore } from '../hooks/usePublicStores';
import { useDirectoryCoordinates } from '../hooks/useDirectoryCoordinates';
import { getLocalActivity } from '../utils/localActivity';
import type { DirectoryLocation, ZipCoordinates } from '../utils/directoryLocation';

type EventRow = { id: string; title: string; description: string; venue: string; city: string; state: string; zip: string; starts_at: string; ends_at: string; image_url: string | null; status: string; event_type: 'business' | 'community' };
const fields = 'id,title,description,venue,city,state,zip,starts_at,ends_at,image_url,status,event_type';
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
export function EventDiscovery({ location, stores, coordinates, full = false, communityOnly = false }: {
  location: DirectoryLocation | null; stores: PublicStore[]; coordinates: ZipCoordinates | null;
  full?: boolean; communityOnly?: boolean;
}) {
  const [statewide, setStatewide] = useState(false);
  const { rows, loading, failed } = useBusinessActivity('events', location?.state);
  const limit = full ? 100 : 4;
  const byArea = (events: PublicActivity[]) => location
    ? getLocalActivity(events, location, coordinates, limit, statewide)
    : events.slice(0, limit);
  const sections = [
    { id: 'upcoming-events', title: 'Upcoming events', rows: byArea(rows.filter(row => row.event_type !== 'community')) },
    { id: 'community-events', title: 'Community Events', rows: byArea(rows.filter(row => row.event_type === 'community')) },
  ];
  const eventsLink = (community: boolean) => {
    const search = new URLSearchParams(location || undefined);
    if (community) search.set('category', 'community');
    return search.size ? '/events?' + search : '/events';
  };

  return <>
    {full && (
      <div className="mb-6 space-y-4">
        <h1 className="text-3xl font-bold sm:text-5xl">Events</h1>
        <nav className="flex flex-wrap gap-4" aria-label="Event categories">
          <Link className="bz-text-link" aria-current={!communityOnly ? 'page' : undefined} to={eventsLink(false)}>All events</Link>
          <Link className="bz-text-link" aria-current={communityOnly ? 'page' : undefined} to={eventsLink(true)}>Community Events</Link>

        </nav>
        {location?.city && <FollowBusinessButton city={location.city} state={location.state} />}
        {location && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{[location.city, location.state].filter(Boolean).join(', ')}</span>
          <button type="button" className="min-h-11 rounded border px-3 aria-pressed:bg-amber-100" onClick={() => setStatewide(false)} aria-pressed={!statewide}>Nearby first</button>
          <button type="button" className="min-h-11 rounded border px-3 aria-pressed:bg-amber-100" onClick={() => setStatewide(true)} aria-pressed={statewide}>Statewide</button>
        </div>}
      </div>
    )}
    {sections.filter(section => !communityOnly || section.id === 'community-events').map(section => (
      <section key={section.id} className="hm-shop hm-events-section mb-8" aria-labelledby={section.id}>
        <div className="hm-section-heading">
          <h2 id={section.id}>{section.title}</h2>
          {!full && <Link className="hm-all-link" to={eventsLink(section.id === 'community-events')}>See more <span className="sr-only">{section.title.toLowerCase()}</span></Link>}
        </div>
        {section.rows.length > 0
          ? <BusinessActivityCards rows={section.rows} stores={stores} events />
          : loading ? <p role="status">Loading events…</p>
          : <p>{failed ? 'Events are temporarily unavailable.' : `No ${section.title.toLowerCase()}${location ? ' in this area' : ''} yet.`}</p>}
      </section>
    ))}
    {full && <Link className="bz-text-link" to="/business/events">Manage business events</Link>}
  </>;
}

export function EventsPage() {
  const [params] = useSearchParams();
  const { user, profile } = useAuth();
  const location = useShoppingArea(params, user ? profile : null);
  const coordinates = useDirectoryCoordinates(Boolean(location?.zip));
  const { stores } = usePublicStores();
  return <PublicLayout><EventDiscovery location={location} stores={stores} coordinates={coordinates} full communityOnly={params.get('category') === 'community'} /></PublicLayout>;
}

export function ManageEventsPage(){
 const {user,hasRole}=useAuth();const allowed=hasRole('seller')||hasRole('admin');
 const {rows:events,loading,error:loadError,reload:load}=useOwnedBusinessList<EventRow>(allowed?user?.id:undefined,'business_events',fields,'starts_at');const [editing,setEditing]=useState<EventRow|null>(null);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [photo,setPhoto]=useState('');
 const localDate=(v:string)=>{const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!user||!allowed||busy)return;const f=new FormData(e.currentTarget);const val=(k:string)=>String(f.get(k)||'').trim();const start=new Date(val('starts_at')),end=new Date(val('ends_at'));if(!Number.isFinite(+start)||!Number.isFinite(+end)||end<=start){setMessage('End time must be after start time.');return;}const payload={title:val('title'),description:val('description'),venue:val('venue'),city:val('city'),state:val('state').toUpperCase(),zip:val('zip'),starts_at:start.toISOString(),ends_at:end.toISOString(),image_url:photo||null,status:val('status'),event_type:val('event_type')};setBusy(true);try{const q=editing?supabase.from('business_events').update(payload).eq('id',editing.id).eq('owner_user_id',user.id):supabase.from('business_events').insert({...payload,owner_user_id:user.id});const {error}=await q;if(error){setMessage(error.message);return;}setEditing(null);setPhoto('');setMessage('Event saved.');await load();}finally{setBusy(false);}}
 async function cancel(id:string){if(!user)return;const {error}=await supabase.from('business_events').update({status:'cancelled'}).eq('id',id).eq('owner_user_id',user.id);setMessage(error?error.message:'Event canceled.');await load();}

 async function remove(event: EventRow) {
   if (!user || busy) return;
   setBusy(true);
   try {
     const { data, error } = await supabase.from('business_events').delete()
       .eq('id', event.id).eq('owner_user_id', user.id).neq('status', 'published').select('id').maybeSingle();
     if (error || !data) {
       setMessage(error?.message || 'Cancel the published event before deleting it.');
       return;
     }
     if (editing?.id === event.id) { setEditing(null); setPhoto(''); }
     setMessage('Event deleted.');
     await load();
   } catch {
    setMessage('The event could not be deleted.');
  } finally { setBusy(false); }
 }
 if(!allowed)return <main className="p-6">An active seller account is required to publish events.</main>;
 return <main className="mx-auto max-w-3xl space-y-4 p-4 text-slate-900"><h1 className="text-2xl font-bold">Manage business events</h1><p>Publish events for free. Enter times in your device’s local time zone.</p><form key={editing?.id||'new'} onSubmit={save} className="space-y-3 rounded-xl bg-white p-4">
 {(['title','venue','city','state','zip'] as const).map(k=><label key={k} className="block">{({title:'Event name',venue:'Public venue / address',city:'City',state:'State (two letters)',zip:'ZIP code',})[k]}<input className={inputClass} name={k} defaultValue={editing?.[k]||''} required pattern={k==='state'?'[A-Za-z]{2}':k==='zip'?'[0-9]{5}':undefined}/></label>)}
 <label className="block">Event type
   <select className={inputClass} name="event_type" defaultValue={editing?.event_type || 'business'}>
     <option value="business">Business event</option>
     <option value="community">Community event</option>
   </select>
 </label>
 <ImageUploader label="Event photo" currentImageUrl={photo} onImageUpload={setPhoto} folderPath={`${user?.id}/events`} aspectRatio="banner" />
 <label className="block">Description<textarea className={inputClass} name="description" maxLength={4000} defaultValue={editing?.description||''}/></label>
 {(['starts_at','ends_at'] as const).map(k=><label key={k} className="block">{k==='starts_at'?'Starts':'Ends'}<input className={inputClass} name={k} type="datetime-local" required defaultValue={editing?localDate(editing[k]):''}/></label>)}
 <label className="block">Status<select className={inputClass} name="status" defaultValue={editing?.status||'draft'}><option value="draft">Draft</option><option value="published">Published</option><option value="cancelled">Canceled</option></select></label>
 <button disabled={busy} className="rounded-lg bg-yellow-400 px-4 py-2 font-bold">{busy?'Saving…':'Save event'}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setPhoto('');}} className="ml-3">Stop editing</button>}</form>
 <p role="status">{message}</p><section aria-labelledby="saved-events" className="space-y-2">
 <h2 id="saved-events" className="text-lg font-bold">Saved events</h2>
 {user?.email&&<p className="text-sm">Signed in as {user.email}</p>}
 <BusinessListStatus loading={loading} error={loadError} empty={events.length===0?'No events saved for this account.':undefined} reload={load}/>{events.map(e=><div key={e.id} className="rounded-lg border bg-white p-3"><strong>{e.title}</strong> · {e.event_type === 'community' ? 'Community event' : 'Business event'} · {e.status}<div className="flex flex-wrap items-center gap-4">{e.status === 'published' && Date.parse(e.ends_at) > Date.now() && <ActivityShareButton path={activityPath('events', e.id)} title={e.title} />}<button onClick={()=>{setEditing(e);setPhoto(e.image_url||'');}}>Edit</button>{e.status!=='cancelled'&&<button onClick={()=>void cancel(e.id)}>Cancel event</button>}{e.status!=='published'&&<ConfirmBusinessDeletion name={e.title} busy={busy} onDelete={() => remove(e)} />}</div></div>)}</section><Link to="/events">View public events</Link></main>;
}
