import { Link, useSearchParams } from 'react-router-dom';
import RecreationPlaces from '../components/RecreationPlaces';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { usePublicStores } from '../hooks/usePublicStores';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { getLocalRecreation } from '../utils/localRecreation';

export default function ThingsToDoPage() {
  const [params] = useSearchParams();
  const { user, profile, hasRole } = useAuth();
  const area = useShoppingArea(params, user ? profile : null);
  const { stores, loading, error } = usePublicStores();
  const places = getLocalRecreation(area, stores);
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
    {places.length ? <RecreationPlaces places={places} />
      : !area?.city ? <p>Choose a town to see places to visit.</p>
      : loading ? <p role="status">Loading local places…</p>
      : error ? <p role="status">Local places couldn’t load.</p>
      : <p>No recreation listings in {area.city} yet.</p>}
    <div className="mt-6">
      <Link className="bz-text-link" to={withDirectoryLocation(publishPage, area)}>Start Your Free Business Page</Link>
    </div>
  </PublicLayout>;
}
