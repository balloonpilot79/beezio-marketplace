import { paymentsAvailable } from '../utils/freeHostingSignup';
import type { ReactNode } from 'react';
import { MapPin, Search } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useCart } from '../contexts/CartContext';
import { localFrontDoorScopePath, localFrontDoorCategoryPath, localFrontDoorSignupPath } from '../utils/localFrontDoorRouting';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import '../styles/beezio-discovery.css';

export default function DiscoveryHeader({ area = null, showSearch = true, showArea = showSearch, locationControl }: {
  area?: DirectoryLocation | null; showSearch?: boolean; showArea?: boolean; showSectionLinks?: boolean; locationControl?: ReactNode;
}) {
  const { user } = useAuth();
  const { getTotalItems } = useCart();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const count = getTotalItems();
  const home = area?.city ? withDirectoryLocation('/home', area) : '/';
  const scoped = (category: string) => localFrontDoorCategoryPath(category, area, search) || '/home?changeLocation=1';
  const dealsPath = area?.city ? scoped('deals') : '/national-deals';
  const signIn = '/auth/login?' + new URLSearchParams({ audience: 'buyer', next: pathname + search });

  return <header className="discovery-header">
    <nav className="discovery-header-inner" aria-label="Main navigation">
      <Link className="discovery-wordmark" aria-label="Beezio home" to={home}><span aria-hidden="true">⬡</span>beezio<b>.</b></Link>
      {showArea && (locationControl || <Link className="discovery-header-area" to={withDirectoryLocation('/home?changeLocation=1', area)} aria-label={area?.city ? `Change location: ${area.city}, ${area.state}` : 'Choose your town or ZIP'}>
          <MapPin size={16} aria-hidden="true" /><span>{area?.city ? `${area.city}, ${area.state}` : 'Choose town or ZIP'}</span>
        </Link>)}
      {showSearch && <form className="discovery-header-search" role="search" onSubmit={event => {
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get('q') || '').trim();
          navigate(localFrontDoorScopePath(area?.city ? 'local' : 'nationwide', area, search, q));
        }}>
          <button type="submit" aria-label="Search"><Search size={18} aria-hidden="true" /></button>
          <input type="search" name="q" aria-label="Search Beezio products" placeholder="Find products & local stores" maxLength={100} />
        </form>}
      <div className="discovery-header-actions">
        {paymentsAvailable && <Link className="discovery-cart-link" aria-label={count ? `Cart, ${count} items` : 'Cart'} to="/cart">Cart ({count})</Link>}
        <Link className="main-street-login" to={user ? '/account' : signIn}>{user ? 'My account' : 'Sign in'}</Link>
        <Link className="main-street-sell" to={user ? '/sell' : localFrontDoorSignupPath('sell', area, search)}>Sell free</Link>
      </div>
      <div className="discovery-header-links main-street-navlinks" aria-label="Shop and discover">
        <Link to={dealsPath}>Daily Deals</Link>
        <Link to={scoped('shop')}>Shop Local</Link>
        <Link to={localFrontDoorScopePath('nationwide', area, search)}>Marketplace</Link>
        <Link to="/national-deals#travel-deals">Things to Do</Link>
      </div>
    </nav>
  </header>;
}
