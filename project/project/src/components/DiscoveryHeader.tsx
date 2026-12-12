import type { ReactNode } from 'react';
import { CircleDollarSign, MapPin, Search, ShoppingCart, UserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useCart } from '../contexts/CartContext';
import { localFrontDoorScopePath } from '../utils/localFrontDoorRouting';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import '../styles/beezio-discovery.css';

export default function DiscoveryHeader({ area = null, showSearch = true, showArea = showSearch, showSectionLinks = true, locationControl }: {
  area?: DirectoryLocation | null; showSearch?: boolean; showArea?: boolean; showSectionLinks?: boolean; locationControl?: ReactNode;
}) {
  const { user } = useAuth();
  const { getTotalItems } = useCart();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const count = getTotalItems();
  const home = area?.city ? withDirectoryLocation('/home', area) : '/';
  const signIn = '/auth/login?' + new URLSearchParams({ audience: 'buyer', next: pathname + search });

  return <header className="discovery-header">
    <nav className="discovery-header-inner" aria-label="Main navigation">
      <Link className="discovery-wordmark" aria-label="Beezio home" to={home}><span aria-hidden="true">B</span>Beezio</Link>
      {showSectionLinks && <div className="discovery-header-links">
        <Link to={withDirectoryLocation('/marketplace', area)}>Shop</Link>
        <Link to="/sell">Sell</Link>
        <Link className="discovery-earn-link" to="/earn" aria-label="Earn on Beezio">Earn</Link>
      </div>}
      {showArea && (locationControl || <Link className="discovery-header-area" to={withDirectoryLocation('/home?changeLocation=1', area)} aria-label={area?.city ? `Change location: ${area.city}, ${area.state}` : 'Choose your town or ZIP'}>
          <MapPin size={16} aria-hidden="true" /><span>{area?.city ? `${area.city}, ${area.state}` : 'Choose location'}</span>
        </Link>)}
      {showSearch && <form className="discovery-header-search" role="search" onSubmit={event => {
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get('q') || '').trim();
          navigate(localFrontDoorScopePath(area?.city ? 'local' : 'nationwide', area, search, q));
        }}>
          <button type="submit" aria-label="Search"><Search size={18} aria-hidden="true" /></button>
          <input type="search" name="q" aria-label="Search Beezio products" placeholder="Search products…" maxLength={100} />
        </form>}
      <b className="discovery-header-actions">
        <Link className="px-1" to={home}>Home</Link>
        {!showSectionLinks && <Link className="discovery-earn-link" to="/earn" aria-label="Earn on Beezio"><CircleDollarSign size={15} aria-hidden="true" />Earn</Link>}
        <Link aria-label={count ? `Cart, ${count} items` : 'Cart'} to="/cart"><ShoppingCart size={19} aria-hidden="true" />{count > 0 && <small>{count}</small>}</Link>
        <Link aria-label={user ? 'My account' : 'Sign in'} to={user ? '/account' : signIn}><UserRound size={20} aria-hidden="true" /></Link>
      </b>
    </nav>
  </header>;
}
