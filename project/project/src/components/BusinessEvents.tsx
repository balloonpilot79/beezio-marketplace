import { CalendarDays } from 'lucide-react';
import { currentReviewedTown } from './daytonaMarket.js';
import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import { isUpcomingBusinessEvent } from '../utils/upcomingBusinessEvents';
import FollowBusinessButton from './FollowBusinessButton';
import BusinessListStatus from './BusinessListStatus';
import '../styles/business-events.css';
import { useOwnedBusinessList } from '../hooks/useOwnedBusinessList';
import ConfirmBusinessDeletion from './ConfirmBusinessDeletion';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { activityPath, eventCategories, type EventCategory, type PublicActivity } from '../../shared/publicBusinessActivity';
import { publicWebUrl } from '../../shared/publicWebUrl';
import ActivityShareButton from './ActivityShareButton';
import PublicLayout from './layout/PublicLayout';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useShoppingArea } from '../hooks/useShoppingArea';
import BusinessActivityCards from './BusinessActivityCards';
import EditorialLocalEvents, { selectEditorialEvents } from './EditorialLocalEvents';
import ImageUploader from './ImageUploader';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { usePublicStores, type PublicStore } from '../hooks/usePublicStores';
import { useDirectoryCoordinates } from '../hooks/useDirectoryCoordinates';
import { getLocalActivity } from '../utils/localActivity';
import { directoryPriority, withDirectoryLocation, type DirectoryLocation, type ZipCoordinates } from '../utils/directoryLocation';

type EventRow = { id: string; title: string; description: string; venue: string; city: string; state: string; zip: string; starts_at: string; ends_at: string; image_url: string | null; status: string; event_type: 'business' | 'community'; event_category: EventCategory | null; event_url: string | null };
const fields = 'id,title,description,venue,city,state,zip,starts_at,ends_at,image_url,status,event_type,event_category,event_url';
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
const eventSections = [
  { id: 'upcoming-events', title: 'Upcoming Events', community: false },
  { id: 'community-events', title: 'Community Events', community: true },
] as const;

export function EventSections({ rows, stores, location, home = false, loading, failed, communityOnly = false, only }: {
  rows: PublicActivity[]; stores: PublicStore[]; location: DirectoryLocation | null;
  home?: boolean; loading?: boolean; failed?: boolean; communityOnly?: boolean; only?: 'upcoming-events' | 'community-events';
}) {
  return eventSections.filter(section => (!only || section.id === only) && (!communityOnly || section.community)).map(section => {
    const events = rows.filter(row => isUpcomingBusinessEvent(row) && (row.event_type === 'community') === section.community).slice(0, home ? 4 : 100);
    if (!events.length && (home || rows.length)) return null;
    return <section key={section.id} className={home ? 'hm-shop hm-events-section' : 'hm-shop hm-events-section mb-8'} aria-labelledby={section.id}>
      <div className="hm-section-heading">
        <h2 id={section.id}>{section.title}</h2>
        {home && <Link className="hm-all-link" to={withDirectoryLocation(section.community ? '/events?category=community' : '/events', location)}>
          See more <span className="sr-only">{section.title.toLowerCase()}</span>
        </Link>}
      </div>
      {events.length > 0
        ? <BusinessActivityCards rows={events} stores={stores} location={location} home={home} horizontal={home && !section.community && events.length < 3} events />
        : loading ? <p role="status">Loading events…</p>
        : <p>{failed ? 'Events are temporarily unavailable.' : `No ${section.title.toLowerCase()}${location ? ' in this area' : ''} yet.`}</p>}
    </section>;
  });
}

const reviewedVenuePhotos = {
  lake: {url:'/daytona-market/orlando-day-cc.webp', caption:'Lake Eola Park · venue photo', source:'https://commons.wikimedia.org/wiki/File:Lake-eola-park-orlando-florida.jpg', credit:'OrlandoThings.com', license:'https://creativecommons.org/licenses/by-sa/4.0/'},
  leu: {url:'/daytona-market/leu-gardens-cc.webp', caption:'Harry P. Leu Gardens · venue photo', source:'https://commons.wikimedia.org/wiki/File:Harry_P._Leu_Gardens_(9059614612).jpg', credit:'KimonBerlin', license:'https://creativecommons.org/licenses/by-sa/2.0/'},
} as const;
type ReviewedEvent = {id: string; title: string; place: string; when: string; desc: string; url: string};

export function reviewedTownEventCards(location: DirectoryLocation | null, native: Pick<PublicActivity, 'title'>[], now = Date.now()): ReviewedEvent[] {
  if (!location?.city) return [];
  const key = (title: string) => title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const seen = new Set(native.map(event => key(event.title)));
  return (currentReviewedTown(location.city, location.state, now)?.upcoming ?? []).flatMap(row => {
    const titleKey = key(row.title);
    const url = publicWebUrl(row.url);
    if (!url || seen.has(titleKey)) return [];
    seen.add(titleKey);
    return [{id: row.id, title: row.title, place: row.place, when: row.when, desc: row.desc, url}];
  });
}

function ReviewedTownEvents({ events }: { events: ReviewedEvent[] }) {
  if (!events.length) return null;
  return <section className="mb-8" aria-label="Featured upcoming local events">
    <h2 className="mb-3 text-2xl font-bold">Featured upcoming events</h2>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {events.map(row => {
        const photo = /^Lake Eola Park/i.test(row.place) ? reviewedVenuePhotos.lake :
          /Leu Gardens/i.test(row.place) ? reviewedVenuePhotos.leu : undefined;
        const dateArt = <div className="bz-event-date-art" aria-hidden="true"><CalendarDays size={25} /><strong>{row.when}</strong></div>;
        return <li className="bz-panel overflow-hidden" key={row.id}>
          <PhotoFirstTownEntry photos={[photo?.url]} fallback={dateArt}>{(url,onError) => <figure className="m-0">
            <a href={row.url} target="_blank" rel="noreferrer" aria-label={row.title}><img src={url} onError={onError}
              className="aspect-video w-full object-cover" width="640" height="360" loading="lazy" alt={photo?.caption || ''} /></a>
            {photo && <figcaption className="px-3 py-1 text-xs text-slate-600">{photo.caption} · <a className="underline" href={photo.source}>{photo.credit}</a> · <a className="underline" href={photo.license}>License</a></figcaption>}
          </figure>}</PhotoFirstTownEntry>
          <div className="space-y-1 p-4"><p className="text-sm font-semibold">{row.when}</p><h3 className="text-lg font-bold">{row.title}</h3>
            <p className="text-sm text-slate-600">{row.place}</p><p className="text-sm">{row.desc}</p>
            <a className="bz-text-link inline-flex min-h-11 items-center" href={row.url} target="_blank" rel="noreferrer">See organizer details</a>
          </div>
        </li>;
      })}
    </ul>
  </section>;
}

function EventDiscovery({ location, stores, coordinates, communityOnly }: {
  location: DirectoryLocation | null; stores: PublicStore[]; coordinates: ZipCoordinates | null; communityOnly: boolean;
}) {
  const [scope, setScope] = useState<'local' | 'nearby' | 'state'>('local');
  const { rows, loading, failed } = useBusinessActivity('events', location?.state);
  const relevant = rows.filter(row => isUpcomingBusinessEvent(row) && (!communityOnly || row.event_type === 'community'));
  const events = !location || !location.city || scope === 'state' ? relevant :
    getLocalActivity(relevant, location, coordinates, relevant.length)
      .filter(event => directoryPriority(event, location, coordinates).rank <= (scope === 'nearby' ? 1 : 0));
  const showEditorial = scope === 'local';
  const reviewed = showEditorial && !communityOnly ? reviewedTownEventCards(location, events) : [];
  const hasEditorial = reviewed.length > 0 || (showEditorial && selectEditorialEvents(location, events).length > 0);
  return <>
    <div className="mb-6 space-y-4">
      <h1 className="text-3xl font-bold sm:text-5xl">{location?.city ? `Events in ${location.city}` : 'Events'}</h1>
      <nav className="flex flex-wrap gap-4" aria-label="Event categories">
        <Link className="bz-text-link" aria-current={!communityOnly ? 'page' : undefined} to={withDirectoryLocation('/events', location)}>All events</Link>
        <Link className="bz-text-link" aria-current={communityOnly ? 'page' : undefined} to={withDirectoryLocation('/events?category=community', location)}>Community Events</Link>
      </nav>
      {location?.city && <FollowBusinessButton city={location.city} state={location.state} />}
      {location && <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{[location.city, location.state].filter(Boolean).join(', ')}</span>
        {([['local', 'This town'], ['nearby', 'Include nearby towns'], ['state', 'Statewide']] as const).map(([value, label]) =>
          <button key={value} type="button" className="min-h-11 rounded border px-3 aria-pressed:bg-amber-100"
            onClick={() => setScope(value)} aria-pressed={scope === value}>{label}</button>)}
        <Link className="bz-text-link" to={withDirectoryLocation('/things-to-do', location)}>Things to Do</Link>
      </div>}
    </div>
    <ReviewedTownEvents events={reviewed} />
    {events.length ? <EventSections rows={events} stores={stores} location={location} communityOnly={communityOnly} />
      : hasEditorial ? null : <p className="mb-6" role="status">{loading ? 'Loading events…' : failed ? 'Events are temporarily unavailable.' :
        `No matching events ${scope === 'local' && location?.city ? 'in ' + location.city : 'in this area'} yet.`}</p>}
    {showEditorial && <EditorialLocalEvents location={location} businessEvents={events} />}
    <Link className="bz-text-link" to="/business/events">Manage business events</Link>
  </>;
}

export function EventsPage() {
  const [params] = useSearchParams();
  const { user, profile } = useAuth();
  const location = useShoppingArea(params, user ? profile : null);
  const coordinates = useDirectoryCoordinates(Boolean(location?.zip));
  const { stores } = usePublicStores();
  return <PublicLayout><EventDiscovery location={location} stores={stores} coordinates={coordinates} communityOnly={params.get('category') === 'community'} /></PublicLayout>;
}

export function ManageEventsPage(){
 const {user,hasRole}=useAuth();const allowed=hasRole('seller')||hasRole('admin');
 const {rows:events,loading,error:loadError,reload:load}=useOwnedBusinessList<EventRow>(allowed?user?.id:undefined,'business_events',fields,'starts_at');const [editing,setEditing]=useState<EventRow|null>(null);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [photo,setPhoto]=useState('');
 const localDate=(v:string)=>{const d=new Date(v);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 async function save(event: FormEvent<HTMLFormElement>) {
   event.preventDefault();
   if (!user || !allowed || busy) return;
   const form = new FormData(event.currentTarget);
   const value = (key: string) => String(form.get(key) || '').trim();
   const starts = new Date(value('starts_at'));
   const ends = new Date(value('ends_at'));
   if (!Number.isFinite(+starts) || !Number.isFinite(+ends) || ends <= starts) {
     setMessage('End time must be after start time.');
     return;
   }
   const link = value('event_url');
   const eventUrl = publicWebUrl(link);
   if (link && !eventUrl) {
     setMessage('Enter a public HTTPS ticket or information link.');
     return;
   }
   const payload = {
     title: value('title'),
     description: value('description'),
     venue: value('venue'),
     city: value('city'),
     state: value('state').toUpperCase(),
     zip: value('zip'),
     starts_at: starts.toISOString(),
     ends_at: ends.toISOString(),
     image_url: photo || null,
     status: value('status'),
     event_type: value('event_type'),
     event_category: value('event_category') || null,
     event_url: eventUrl || null,
   };
   setBusy(true);
   try {
     const request = editing
       ? supabase.from('business_events').update(payload).eq('id', editing.id).eq('owner_user_id', user.id)
       : supabase.from('business_events').insert({ ...payload, owner_user_id: user.id });
     const { error } = await request;
     if (error) {
       setMessage(error.message);
       return;
     }
     setEditing(null);
     setPhoto('');
     setMessage('Event saved.');
     await load();
   } finally {
     setBusy(false);
   }
 }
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
 <label className="block">Event category (optional)
   <select className={inputClass} name="event_category" defaultValue={editing?.event_category || ''}>
     <option value="">Choose a category</option>
     {Object.entries(eventCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
   </select>
 </label>
 <label className="block">Official tickets or information link (optional)
   <input className={inputClass} name="event_url" type="url" maxLength={2048} defaultValue={editing?.event_url || ''} />
 </label>
 <ImageUploader label="Event photo" currentImageUrl={photo} onImageUpload={setPhoto} folderPath={`${user?.id}/events`} aspectRatio="banner" />
 <label className="block">Description<textarea className={inputClass} name="description" maxLength={4000} defaultValue={editing?.description||''}/></label>
 {(['starts_at','ends_at'] as const).map(k=><label key={k} className="block">{k==='starts_at'?'Starts':'Ends'}<input className={inputClass} name={k} type="datetime-local" required defaultValue={editing?localDate(editing[k]):''}/></label>)}
 <label className="block">Status<select className={inputClass} name="status" defaultValue={editing?.status||'draft'}><option value="draft">Draft</option><option value="published">Published</option><option value="cancelled">Canceled</option></select></label>
 <button disabled={busy} className="rounded-lg bg-yellow-400 px-4 py-2 font-bold">{busy?'Saving…':'Save event'}</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setPhoto('');}} className="ml-3">Stop editing</button>}</form>
 <p role="status">{message}</p><section aria-labelledby="saved-events" className="space-y-2">
 <h2 id="saved-events" className="text-lg font-bold">Saved events</h2>
 {user?.email&&<p className="text-sm">Signed in as {user.email}</p>}
 <BusinessListStatus loading={loading} error={loadError} empty={events.length===0?'No events saved for this account.':undefined} reload={load}/>{events.map(e=><div key={e.id} className="rounded-lg border bg-white p-3"><strong>{e.title}</strong> · {e.event_type === 'community' ? 'Community event' : 'Business event'} · {e.status}<div className="flex flex-wrap items-center gap-4">{e.status === 'published' && Date.parse(e.ends_at) > Date.now() && <ActivityShareButton path={activityPath('events', e.id)} title={e.title} event={{id:e.id,city:e.city,state:e.state,photo:e.image_url||undefined}} />}<button onClick={()=>{setEditing(e);setPhoto(e.image_url||'');}}>Edit</button>{e.status!=='cancelled'&&<button onClick={()=>void cancel(e.id)}>Cancel event</button>}{e.status!=='published'&&<ConfirmBusinessDeletion name={e.title} busy={busy} onDelete={() => remove(e)} />}</div></div>)}</section><Link to="/events">View public events</Link></main>;
}
