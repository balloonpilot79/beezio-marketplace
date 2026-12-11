import { MARKETPLACE_ITEM_PRICING_COPY } from '../../shared/marketplaceSaleV2';
import { lazy, Suspense, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { claimPlans } from '../../shared/directoryClaim';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { localFrontDoorLinks } from '../utils/localFrontDoorRouting';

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
      <Link to="/earn" className="inline-flex min-h-11 items-center">Earn</Link>
      <Link to={user ? '/account' : '/auth/login'} className="inline-flex min-h-11 items-center font-semibold sm:ml-auto">{user ? 'Dashboard' : 'Sign In'}</Link>
    </nav>
  </header>;
}

export default function FrontDoorPage() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  if (pathname === '/earn' || pathname === '/earn/') {
    return <PublicLayout contentClassName="max-w-5xl">
      <h1 className="text-4xl font-bold">Earn with Beezio</h1>
      <p className="my-4 text-lg text-slate-700">Choose what you want to share. It’s free to get started.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="bz-panel space-y-3 p-5">
          <h2 className="text-xl font-bold">Open a free affiliate store</h2>
          <p>Add eligible products from Beezio sellers to your free affiliate store. Earn on qualifying sales you bring in; the seller fulfills the order.</p>
          <Link className="bz-button bz-button-outline" to={user ? '/affiliates' : '/signup?role=affiliate'}>{user ? 'Explore product promotion' : 'Sign up to promote products'}</Link>
        </section>
        <section className="bz-panel space-y-3 p-5">
          <h2 className="text-xl font-bold">Refer businesses</h2>
          <p>Referral rewards apply only to qualifying payments under the applicable program terms.</p>
          {import.meta.env.VITE_MARKETPLACE_ITEM_PRICING_V2 === 'true' &&
            <p>{MARKETPLACE_ITEM_PRICING_COPY.referral} Free listings do not earn a payout.</p>}
          <p className="text-sm text-slate-600">The separate business subscription program uses its own rules for qualifying subscription payments.</p>
          <p className="text-sm text-slate-600">Free claims and outside transactions don’t pay this commission. Payout rules and holds apply.</p>
          <Link className="bz-button bz-button-gold" to={user ? '/business/invites' : '/signup?role=influencer'}>Get My Referral Link</Link>
        </section>
      </div>
      <div className="mt-4 flex flex-wrap gap-4"><Link className="bz-text-link" to="/referrals">How referrals work</Link>
        <Link className="bz-text-link" to="/affiliate">Affiliate earnings dashboard</Link></div>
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
      <h1 className="text-4xl font-bold">List &amp; Sell Free</h1>
      <p className="my-4 text-slate-700">Choose how you want to get started. A basic directory listing is free and needs no credit card.</p>
      <nav className="mb-4 flex flex-wrap gap-4" aria-label="Quick starts">
        <a className="bz-text-link" href="#business-plans">Compare business plans</a>
        <Link className="bz-text-link" to="/earn">Earn with Beezio</Link>
        <Link className="bz-text-link" to="/join-business">Join Beezio for businesses</Link>
      </nav>
      <div className="grid gap-3 sm:grid-cols-2">{picks.map(([label, path, description]) => <Link key={label} to={path} className="bz-panel block p-5 hover:border-amber-500"><h2 className="text-xl font-bold">{label}</h2><p className="mt-2">{description}</p></Link>)}</div>
      <Link className="mt-5 inline-block bz-text-link" to={user ? '/business/community' : '/signup?intent=community'}>My business isn’t listed yet</Link>
      <section id="business-plans" className="mt-8 scroll-mt-20 border-t pt-6" aria-labelledby="business-plans-heading">
        <h2 id="business-plans-heading" className="text-2xl font-bold">Business plans</h2>
        <p className="my-3">One directory membership covers your business. If you sell vehicles or list properties, Growth or Dominance unlocks bulk inventory tools after your claim is approved.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(claimPlans) as (keyof typeof claimPlans)[]).map(key => {
            const plan = claimPlans[key];
            return <section className="bz-panel p-4" key={key}>
              <h3 className="text-xl font-bold">{plan.name}</h3>
              <p className="mt-1 font-semibold">${plan.price}{key !== 'free' && '/month'}</p>
              <ul className="my-3 list-disc space-y-1 pl-5 text-sm">{plan.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
              <Link className={key === 'free' ? 'bz-button bz-button-outline' : 'bz-button bz-button-gold'}
                to={key === 'free' || !user ? '/stores?scope=local' : '/business/claims'}>
                {key === 'free' ? 'Find and claim free' : user ? 'View upgrade options' : 'Claim a business to upgrade'}
              </Link>
            </section>;
          })}
        </div>
        <p className="mt-3 text-sm text-slate-600">Paid plans renew monthly through PayPal. Featured placement depends on availability. No subscription is started from this page.</p>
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
    <TownDirectoryPage key={pilot} homeTown={pilot} />
  </Suspense>;
  return <div className="hm-page discovery-page discovery-front">
    <DiscoveryHeader area={area} showSectionLinks={false} />
    <div className="hm-wrap">
      <section className="discovery-hero discovery-home-hero" aria-labelledby="discovery-home-title">
        <h1 id="discovery-home-title">Shop Local, Sell Everywhere.</h1>
        <p>Find local deals, products, and services near you.</p>
        <div className="discovery-cta-row">
          <Link className="discovery-button discovery-gold" to={local.shop}>Shop local deals and products</Link>
          <Link className="discovery-button" to="/sell">List your business free</Link>
          <Link className="discovery-text-link" to="/earn">Earn by promoting</Link>
        </div>
      </section>
      {approximate && area?.city && <p className="discovery-location-note">Showing results near {area.city}, {area.state}.</p>}
      {area?.city && <Suspense fallback={<p className="mt-4 text-sm" role="status">Loading local highlights…</p>}>
        <TownHomePreview key={`${area.state}:${area.city}`} location={area} />
      </Suspense>}
      <TownLinks area={area} productRail />
      <Link className="discovery-text-link" to={local.town}>{area?.city ? `Explore ${area.city}` : 'Choose your town'}</Link>
    </div>
  </div>;
}
