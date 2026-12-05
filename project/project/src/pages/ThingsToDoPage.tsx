import LocalTaggedDeals from '../components/LocalTaggedDeals';
import TownMapBusinesses from '../components/TownMapBusinesses';
import { publishedDirectoryMarket } from '../../shared/directoryPilot';
import { Link, useSearchParams } from 'react-router-dom';
import RecreationPlaces from '../components/RecreationPlaces';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { usePublicStores } from '../hooks/usePublicStores';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { getLocalRecreation, getNearbyRecreation, matchesRecreation, type RecreationFilter } from '../utils/localRecreation';

export default function ThingsToDoPage() {
  const [params] = useSearchParams();
  const { user, profile, hasRole } = useAuth();
  const area = useShoppingArea(params, user ? profile : null);
  const { stores, loading, error } = usePublicStores();
  const market = publishedDirectoryMarket(area, import.meta.env.VITE_DIRECTORY_PILOT_MARKETS);
  const selected = params.get('type');
  const filter: RecreationFilter | null = selected === 'attractions' || selected === 'adventure' ? selected : null;
  const places = getLocalRecreation(area, stores).filter(place => matchesRecreation(place, filter));
  const nearby = getNearbyRecreation(area, stores).filter(place => matchesRecreation(place, filter));
  const publishPage = user && (hasRole('seller') || hasRole('admin')) ? '/business/community' : '/signup?intent=community';

  return <PublicLayout>
    <header className="mb-6 space-y-3">
      <h1 className="text-3xl font-bold sm:text-5xl">{area?.city ? `Things to Do in ${area.city}` : 'Things to Do'}</h1>
      <p>Find local recreation and check venue hours before you head out.</p>
      <nav className="flex flex-wrap gap-4" aria-label="Explore the area">
        <Link className="bz-text-link" to={withDirectoryLocation('/?changeLocation=1', area)}>Change Location</Link>
        <Link className="bz-text-link" to={withDirectoryLocation('/events', area)}>Upcoming and Community Events</Link>
        <Link className="bz-text-link" to={withDirectoryLocation('/stores', area)}>Business Directory</Link>
      </nav>
    </header>
    <nav className="mb-5 flex flex-wrap gap-2" aria-label="Types of recreation">
      {[[null, 'All activities'], ['attractions', 'Attractions'], ['adventure', 'Adventure']].map(([value, label]) => (
        <Link key={label} className="min-h-11 rounded-lg border px-3 py-2 aria-[current=page]:bg-amber-100"
          aria-current={value === filter ? 'page' : undefined}
          to={withDirectoryLocation('/things-to-do' + (value ? '?type=' + value : ''), area)}>{label}</Link>
      ))}
    </nav>
    {area?.city && !filter && <LocalTaggedDeals location={area} tag="things-to-do" stores={stores} />}
    {places.length ? <RecreationPlaces places={places} />
      : !area?.city ? <p>Choose a town to see places to visit.</p>
      : loading ? <p role="status">Loading local places…</p>
      : error ? <p role="status">Local places couldn’t load.</p>
      : market ? null : <p>No recreation listings in {area.city} yet.</p>}
    {market && area && !loading && !error && <TownMapBusinesses key={market} market={market} stores={stores} city={area.city} state={area.state} category="things-to-do" announceEmpty={!places.length} />}
    {nearby.length > 0 && <section className="mt-6" aria-labelledby="nearby-activities">
      <h2 id="nearby-activities" className="mb-2 text-xl font-bold">Nearby activities</h2>
      <RecreationPlaces places={nearby} />
    </section>}
    <div className="mt-6">
      <Link className="bz-text-link" to={withDirectoryLocation(publishPage, area)}>Start Your Free Business Page</Link>
    </div>
  </PublicLayout>;
}
