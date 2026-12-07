import { Link, useParams, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { EditorialEventCard, selectEditorialEvents } from '../components/EditorialLocalEvents';
import { readDirectoryLocation, withDirectoryLocation } from '../utils/directoryLocation';

export default function CuratedEventPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const location = readDirectoryLocation(params);
  const row = selectEditorialEvents(location, []).find(event => event.id === id);
  return <PublicLayout contentClassName="max-w-2xl space-y-4">
    <Link className="bz-text-link" to={withDirectoryLocation('/events', location)}>Browse local events</Link>
    <h1 className="text-3xl font-bold">{location?.city ? `Local event in ${location.city}, ${location.state}` : 'Local event'}</h1>
    {location && row ? <EditorialEventCard row={row} location={location} />
      : <p>This event has ended or is no longer available.</p>}
  </PublicLayout>;
}
