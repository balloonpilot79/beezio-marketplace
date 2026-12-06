import { lazy, Suspense, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { claimPlans } from '../../shared/directoryClaim';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { localFrontDoorCategoryPath, localFrontDoorLinks, localFrontDoorScopePath } from '../utils/localFrontDoorRouting';

import HomeShoppingHeader from '../components/HomeShoppingHeader';
import { TownCategoryNav, TownMarketIntro, type TownCategory } from '../components/TownMarketIntro';
import { useTownHomepageMedia } from '../hooks/useTownHomepageMedia';
import { MapPin } from 'lucide-react';
import '../styles/beezio-home.css';
import '../styles/front-door.css';

const TownHomePreview = lazy(() => import('../components/TownHomePreview'));

const doors = {
  shop: ['Shop Local & National', '/marketplace', 'Browse your town, your state, or sellers across the country.'],
  sell: ['List & Sell Free', '/sell', 'Start with a free local business listing. No card required.'],
  earn: ['Earn 50% Referrals', '/earn', 'Earn 50% on qualifying Beezio directory subscription payments.'],
} as const;

function EntryCard({ type, to }: { type: keyof typeof doors; to?: string }) {
  const [label, path, description] = doors[type];
  return <Link className={`fd-entry-card fd-entry-card-${type}`} to={to ?? path}>
    <strong>{label} <span aria-hidden="true">→</span></strong>
    <span className="fd-path-description">{description}</span>
  </Link>;
}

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
      <Link to="/earn" className="inline-flex min-h-11 items-center">Earn 50%</Link>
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
          <h2 className="text-xl font-bold">Promote products</h2>
          <p>Share products as a Beezio affiliate and earn the product commission on qualifying sales you refer.</p>
          <Link className="bz-button bz-button-outline" to={user ? '/affiliates' : '/signup?role=affiliate'}>{user ? 'Explore product promotion' : 'Sign up to promote products'}</Link>
        </section>
        <section className="bz-panel space-y-3 p-5">
          <h2 className="text-xl font-bold">Refer businesses</h2>
          <p>Earn 50% on qualifying subscription payments when a business you refer pays for Growth or Dominance, including qualifying renewals.</p>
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
      ['Product Storefront', '/sellers', 'See how storefronts and product selling work.'],
      ['Real Estate', user ? '/business/listings?kind=property' : '/signup?intent=sell', 'Start a business account or manage your property listings.'],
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

const localCategoryKeys: Record<TownCategory, string> = {
  products: 'shop', stores: 'directory', services: 'services', automotive: 'auto',
  vehicles: 'vehicles', homes: 'property', recreation: 'things', events: 'events',
  deals: 'deals', restaurants: 'restaurants', specials: 'specials',
};

function TownFrontDoor() {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const { area, approximate } = useResolvedShoppingArea(searchParams, user ? profile : null);
  const media = useTownHomepageMedia(area);
  const search = searchParams.toString();
  const local = localFrontDoorLinks(area, search);
  const categoryPath = (category: TownCategory) =>
    localFrontDoorCategoryPath(localCategoryKeys[category], area, search) || local.choose;
  const place = area?.city ? `${area.city}, ${area.state}` : 'Find your town';

  const earn = <EntryCard type="earn" />;
  return <div className="hm-page fd-town-page"><div className="hm-wrap">
    <div className="fd-shopping-strip">
      <HomeShoppingHeader title={null}
        locationControl={<Link className="hm-local-location" to={local.choose}>
          <MapPin size={18} aria-hidden="true" />
          <span>{area?.city ? place : 'Choose your town or ZIP'}</span>
          {area?.city && <span className="hm-location-change">Change location</span>}
        </Link>}
        locationNote={approximate && area?.city ? <span className="text-xs text-slate-600">Approximate location</span> : undefined}
        onSearch={query => navigate(localFrontDoorScopePath(area?.city ? 'local' : 'nationwide', area, search, query))}
        scopes={<>
          <Link to={area?.city ? local.shop : local.choose}>Local</Link>
          <Link to={area?.state ? localFrontDoorScopePath('state', area, search) : local.choose}>Statewide</Link>
          <Link to={localFrontDoorScopePath('nationwide', area, search)}>Nationwide</Link>
        </>} />
      <EntryCard type="shop" to={local.shop} />
    </div>
    <TownMarketIntro primary place={place} deals={categoryPath('deals')} directory={categoryPath('stores')}
      photo={media?.photo_url ? { url: media.photo_url, alt: media.photo_alt } : undefined} />
    <TownCategoryNav live pathFor={categoryPath} />
    <Link to={local.town} className="bz-text-link fd-explore">{area?.city ? `Explore ${area.city}` : 'Explore what’s happening around town'}</Link>
    {area?.city ? <Suspense fallback={<><p className="mt-6 text-sm" role="status">Loading local highlights…</p>{earn}</>}>
      <TownHomePreview key={`${area.state}:${area.city}`} location={area} afterDeals={earn} />
    </Suspense> : earn}
    <section className="fd-marketplace" aria-labelledby="fd-marketplace-heading">
      <div>
        <h2 id="fd-marketplace-heading">Beezio Marketplace</h2>
        <p className="mb-2 text-sm text-slate-600">Discover products from independent sellers.</p>
        <Link className="bz-text-link" to={localFrontDoorScopePath('nationwide', area, search)}>Browse the marketplace</Link>
      </div>
      <EntryCard type="sell" />
    </section>
  </div></div>;
}
