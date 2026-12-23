import { MAIN_STREET_HEADLINE, MAIN_STREET_TAGLINE } from '../../shared/mainStreetBrand';
import TownSavingsFallback from '../components/TownSavingsFallback';
import '../components/orlandoEditorialHome.css';
import TownHomeShelf from '../components/TownHomeShelf';
import TownHomeProductRail from '../components/TownHomeProductRail';
import { ArrowRight, Megaphone, Store } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { getNormalizedAccountRoles } from '../utils/accountRoles';
import { localFrontDoorLinks, localFrontDoorScopePath } from '../utils/localFrontDoorRouting';

import { resolvePilotTown } from '../utils/pilotTowns';
import TownLinks from '../components/TownLinks';
import DiscoveryHeader from '../components/DiscoveryHeader';
import '../styles/beezio-home.css';
import '../styles/front-door.css';

const TownDirectoryPage = lazy(() => import('./TownDirectoryPage'));
const TownHomePreview = lazy(() => import('../components/TownHomePreview'));

export function isBeezioFrontDoor(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  return pathname === '/' && !['city', 'state', 'zip', 'town', 'town_slug', 'changeLocation'].some(key => params.has(key));
}

// This runs inside the router. Reading location in the outer App would
// evaluate the root route element on every page before a router exists.
export function BeezioHomeEntry({ townHome }: { townHome: ReactNode }) {
  const { pathname, search } = useLocation();
  return isBeezioFrontDoor(pathname, search) ? <FrontDoorPage /> : <>{townHome}</>;
}

export function EntryHeader({ townStyle = false }: { townStyle?: boolean } = {}) {
  const { user } = useAuth();
  return <header className={townStyle ? "fd-town-header" : "border-b border-slate-200 bg-white"}>
    <nav aria-label="Main navigation" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6">
      <Link to="/" className="inline-flex min-h-11 items-center gap-2 font-bold"><img src="/bumblebee.svg" alt="" className="h-7 w-7" />Beezio</Link>
      <Link to="/marketplace" className="inline-flex min-h-11 items-center">Shop</Link>
      <Link to="/sell" className="inline-flex min-h-11 items-center">Sell</Link>
      <Link to="/earn" className="inline-flex min-h-11 items-center rounded-lg bg-amber-100 px-3 font-bold">Earn on Beezio</Link>
      <Link to={user ? '/account' : '/auth/login'} className="inline-flex min-h-11 items-center font-semibold sm:ml-auto">{user ? 'Dashboard' : 'Sign In'}</Link>
    </nav>
  </header>;
}

export default function FrontDoorPage() {
  const { pathname } = useLocation();
  const { user, profile, userRoles } = useAuth();
  if (pathname === '/earn' || pathname === '/earn/') {
    const roles = getNormalizedAccountRoles(userRoles, profile?.primary_role, profile?.role);
    const canSell = Boolean(user && (roles.includes('seller') || roles.includes('admin')));
    const canPromote = Boolean(user && roles.includes('affiliate'));
    return <PublicLayout contentClassName="max-w-5xl">
      <section className="rounded-3xl border border-amber-200 bg-[#faf6ee] p-5 sm:p-8">
        <p className="bz-eyebrow">Shop local. Sell everywhere.</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-5xl">Earn on Beezio</h1>
        <p className="mt-3 max-w-2xl text-base text-slate-700 sm:text-lg">Sell what you make or help someone else make a sale. You can start with one product.</p>
      </section>
      <div className="my-5 grid gap-4 sm:grid-cols-2">
        <section className="bz-panel flex flex-col items-start gap-3 p-5">
          <span className="rounded-xl bg-amber-100 p-2 text-slate-950"><Store aria-hidden="true" size={23} /></span>
          <h2 className="text-xl font-bold">Sell something of your own</h2>
          <p className="grow text-slate-700">List one item or open a free storefront. Set your price and choose local pickup or shipping.</p>
          <Link className="bz-button bz-button-gold" to={canSell ? '/business/products/add' : '/signup?intent=sell'}>
            {canSell ? 'Add a product' : 'Start selling'} <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </section>
        <section className="bz-panel flex flex-col items-start gap-3 p-5">
          <span className="rounded-xl bg-amber-100 p-2 text-slate-950"><Megaphone aria-hidden="true" size={23} /></span>
          <h2 className="text-xl font-bold">Promote products from other sellers</h2>
          <p className="grow text-slate-700">Choose seller-approved products and share your tracked link. Earn a seller-set commission on qualifying sales, not clicks. The seller fulfills the order.</p>
          <Link className="bz-button bz-button-gold" to={canPromote ? '/affiliate/products' : '/signup?role=affiliate'}>
            {canPromote ? 'Find affiliate offers' : 'Start promoting'} <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </section>
      </div>
      <details className="bz-panel p-4 text-sm">
        <summary className="cursor-pointer py-2 font-semibold">Looking for referral links?</summary>
        <p className="my-2 text-slate-700">Marketplace referrals, product commissions, and planned business promoter commissions are separate. The planned paid program is not open for public enrollment. Free signups, outside transactions, and free directory claims do not earn a payout.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Link className="bz-text-link" to="/referrals">How marketplace referrals work</Link>
          <a className="bz-text-link" href="/promoters/">Promoter rates and business pricing</a>
          <Link className="bz-text-link" to={user ? '/business/invites' : '/signup?role=influencer'}>Get my referral link</Link>
        </div>
      </details>
      {canPromote && <Link className="bz-text-link mt-4 inline-block" to="/affiliate/dashboard">Affiliate tools and earnings</Link>}
    </PublicLayout>;
  }
  if (pathname === '/sell' || pathname === '/sell/') {
    const picks = [
      ['Local Business Directory', '/stores?scope=local', 'Find and claim your existing business for free.'],
      ['Free seller store', '/sellers', 'Open a free store and list your own products. Choose whether affiliates can promote them.'],
      ['Real Estate', user ? '/business/listings?kind=property' : '/signup?intent=sell', 'List local properties free with a verified real estate business account.'],
      ['Auto Dealership', user ? '/business/listings?kind=vehicle' : '/signup?intent=sell', 'Start a business account or manage your vehicle listings.'],
    ] as const;
    return <PublicLayout contentClassName="max-w-5xl">
      <h1 className="text-4xl font-bold">Beezio. It’s your store.</h1>
      <p className="my-4 text-slate-700">Bring your business online with a free storefront or basic directory listing. Set your prices, choose pickup or shipping, and reach shoppers near home and beyond. Standard checkout fees apply to sales.</p>
      <nav className="mb-4 flex flex-wrap gap-4" aria-label="Quick starts">
        <a className="bz-text-link" href="#business-plans">Compare business plans</a>
        <Link className="bz-text-link" to="/earn">Earn with Beezio</Link>
        <Link className="bz-text-link" to="/join-business">Join Beezio for businesses</Link>
      </nav>
      <div className="grid gap-3 sm:grid-cols-2">{picks.map(([label, path, description]) => <Link key={label} to={path} className="bz-panel block p-5 hover:border-amber-500"><h2 className="text-xl font-bold">{label}</h2><p className="mt-2">{description}</p></Link>)}</div>
      <Link className="mt-5 inline-block bz-text-link" to={user ? '/business/community' : '/signup?intent=community'}>My business isn’t listed yet</Link>
      <section id="business-plans" className="mt-8 scroll-mt-20 border-t pt-6" aria-labelledby="business-plans-heading">
        <h2 id="business-plans-heading" className="text-2xl font-bold">Business plans</h2>
        <p className="my-3">A basic directory listing and a seller storefront are free. Paid business plans and advertising are not open for public purchase. Compare planned pricing for local services, retailers, real estate and dealerships.</p>
        <a className="bz-button bz-button-outline" href="/promoters/#pricing">View planned business pricing</a>
        <Link className="mt-2 inline-block bz-text-link" to={user ? '/business/claims' : '/auth/login?audience=business&next=%2Fbusiness%2Fclaims'}>
          {user ? 'Manage my business plan' : 'Already have a business account? Sign in to manage your plan'}
        </Link>
      </section>
    </PublicLayout>;
  }
  return <TownFrontDoor />;
}

function TownFrontDoor() {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  const { area, approximate } = useResolvedShoppingArea(searchParams, user ? profile : null);
  const search = searchParams.toString();
  const local = localFrontDoorLinks(area, search);
  const pilot = hash === '#site-index' ? undefined : resolvePilotTown(area?.city, area?.state);
  if (pilot) return <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    <TownDirectoryPage key={pilot} homeTown={pilot} homeLocation={area || undefined} />
  </Suspense>;
  if (area?.city && area.state && hash !== '#site-index') return <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    <TownDirectoryPage key={area.state + ':' + area.city} homeLocation={area} />
  </Suspense>;
  return <div className="hm-page discovery-page discovery-front">
    <DiscoveryHeader area={area} showSectionLinks={false} />
    <div className="hm-wrap town-home-body">
      <section className="discovery-hero discovery-home-hero town-home-secondary-panel" aria-labelledby="discovery-home-title">
        <div className="main-street-front-copy"><h1 id="discovery-home-title">{MAIN_STREET_HEADLINE}</h1>
        <p className="main-street-tagline">{MAIN_STREET_TAGLINE}</p>
        <p>Discover your town’s shops, restaurants, services and events. Buy from local merchants or explore products from across the country.</p>
        <div className="discovery-cta-row">
          <Link className="discovery-button discovery-gold" to={localFrontDoorScopePath('nationwide', area, search)}>Shop Marketplace</Link>
          <Link className="discovery-button" to="/sell">List your business free</Link>
          <Link className="discovery-text-link" to="/earn">Earn on Beezio</Link>
        </div></div><figure className="main-street-front-photo"><img src="/main-street/main-street.jpg" alt="Illustrative Main Street storefronts"/><figcaption>Main Street illustration</figcaption></figure>
      </section>
      <TownHomeShelf mainStreetNav area={area} chooser={local.town} />
      <TownHomeProductRail area={area} marketplacePath={localFrontDoorScopePath('nationwide', area, search)} />
      <TownSavingsFallback area={area}/>
      {approximate && area?.city && <p className="discovery-location-note">Showing results near {area.city}, {area.state}.</p>}
      {area?.city && <Suspense fallback={<p className="mt-4 text-sm" role="status">Loading local highlights…</p>}>
        <TownHomePreview key={`${area.state}:${area.city}`} location={area} />
      </Suspense>}
      <TownLinks area={area} />
      <Link className="discovery-text-link" to={local.town}>{area?.city ? `Explore ${area.city}` : 'Choose your town'}</Link>
    </div>
  </div>;
}
