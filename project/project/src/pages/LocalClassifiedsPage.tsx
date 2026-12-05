import { Link, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import LocalClassifiedsPanel from '../components/LocalClassifiedsPanel';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { withDirectoryLocation } from '../utils/directoryLocation';

export default function LocalClassifiedsPage() {
  const [params] = useSearchParams();
  const { user, profile } = useAuth();
  const area = useShoppingArea(params, user ? profile : null);
  return (
    <PublicLayout>
      <header className="mb-6 space-y-3">
        <h1 className="text-3xl font-bold sm:text-5xl">{area?.city ? `Local Classifieds in ${area.city}, ${area.state}` : 'Local Classifieds'}</h1>
        <p>Find local help wanted posts, places for rent, and neighbors looking for a place to rent.</p>
        <nav className="flex flex-wrap gap-4" aria-label="Explore the area">
          <Link className="bz-text-link" to={withDirectoryLocation('/', area)}>Back to town</Link>
          <Link className="bz-text-link" to={withDirectoryLocation('/?changeLocation=1', area)}>Change Location</Link>
          <Link className="bz-text-link" to={withDirectoryLocation('/real-estate', area)}>Real Estate</Link>
        </nav>
      </header>
      {area?.city
        ? <LocalClassifiedsPanel key={`${area.state}/${area.city.toLowerCase()}`} city={area.city} stateCode={area.state} />
        : <p>Choose a town to browse or post local classifieds.</p>}
    </PublicLayout>
  );
}
