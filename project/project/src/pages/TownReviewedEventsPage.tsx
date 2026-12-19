import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { townReviewedEvents } from '../../shared/townReviewedEvents';
import PublicLayout from '../components/layout/PublicLayout';
import ActivityShareButton from '../components/ActivityShareButton';

export default function TownReviewedEventsPage() {
  const { state, city, id } = useParams();
  const [search] = useSearchParams();
  const page = townReviewedEvents(state, city);
  if (!page) return <PublicLayout><h1>Town not found</h1><Link to="/events">Browse events</Link></PublicLayout>;
  const visible = id ? page.events.filter(row => row.id === id) : page.events;
  const browse = new URLSearchParams(search);
  browse.set('city', page.area.city);
  browse.set('state', page.area.state);
  const carry = search.size ? '?' + search : '';
  return <PublicLayout>
    <nav aria-label="Town events" className="mb-4 flex flex-wrap gap-4">
      <Link className="bz-text-link" to={page.townPath + carry}>{page.area.city} guide</Link>
      <Link className="bz-text-link" to={id ? page.path + carry : '/events?' + browse}>Browse all local events</Link>
    </nav>
    <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{id ? visible[0]?.title || 'Event no longer listed' : 'Upcoming Events in ' + page.area.city}</h1>
    {id && <Link onClick={()=>trackVisitorAction('town_cta_click',{action_kind:'explore',item_kind:'event'})} className="bz-button bz-button-gold mt-4 inline-flex" to={page.townPath + carry}>Explore {page.area.city} on Beezio</Link>}
    {visible.length > 0 ? <ul className={'mt-6 grid gap-4 ' + (id ? 'max-w-2xl' : 'sm:grid-cols-2 lg:grid-cols-3')}>
      {visible.map(row => <li key={row.id}><article className="bz-panel overflow-hidden">
        <div className="bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-950">{row.when}</div>
        <div className="p-4">
          {!id && <h2 className="text-xl font-bold"><Link className="bz-text-link" to={row.path + carry}>{row.title}</Link></h2>}
          <p className="mt-1 font-semibold">{row.place}</p>
          <p className="my-2 text-slate-700">{row.description}</p>
          <div className="flex flex-wrap items-center gap-3">
            <a onClick={()=>trackVisitorAction('local_event_click',{action_kind:'organizer',item_kind:'event'})} className="bz-button bz-button-outline" href={row.url} target="_blank" rel="noreferrer">See organizer details</a>
            <ActivityShareButton compact path={row.path} title={row.title} event={{id:row.id,city:page.area.city,state:page.area.state,details:row.place+" · "+row.when}} />
          </div>
        </div>
      </article></li>)}
    </ul> : <p className="mt-6">No currently listed events here. <Link className="bz-text-link" to={'/events?' + browse}>See other local events</Link>.</p>}
  </PublicLayout>;
}
