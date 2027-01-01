import ChamberInvitation from '../components/ChamberInvitation';
import BusinessIndustryOptions from '../components/BusinessIndustryOptions';
import { BeezioMark } from '../components/brand/BeezioBrand';
import { MAIN_STREET_HEADLINE, MAIN_STREET_TAGLINE } from '../../shared/mainStreetBrand';
import TownSavingsFallback from '../components/TownSavingsFallback';
import '../components/orlandoEditorialHome.css';
import TownHomeProductRail from '../components/TownHomeProductRail';
import { COMMUNITY_PARTNER_ACCOUNT_PATH, COMMUNITY_PARTNER_LOGIN_PATH, COMMUNITY_PARTNER_SIGNUP_PATH } from '../utils/communityPartner';
import { ArrowRight, Megaphone, Store } from 'lucide-react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { browseShoppingArea, saveShoppingArea } from '../hooks/useShoppingArea';
import { getDeviceShoppingArea } from '../utils/homeShoppingArea';
import townHeroPhotos from '../../shared/townHeroPhotos.json';
import { getNormalizedAccountRoles } from '../utils/accountRoles';
import { localFrontDoorLinks, localFrontDoorScopePath, localFrontDoorCategoryPath, localFrontDoorSignupPath } from '../utils/localFrontDoorRouting';

import { resolvePilotTown } from '../utils/pilotTowns';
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
  return <header className={townStyle ? "fd-town-header" : "border-b border-[#3a4857] bg-[#102c48] text-white"}>
    <nav aria-label="Main navigation" className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6">
      <Link to="/" className="inline-flex min-h-11 items-center gap-2 font-bold"><BeezioMark inverse={!townStyle} /></Link>
      <Link to="/marketplace" className="inline-flex min-h-11 items-center">Shop</Link>
      <Link to="/sell" className="inline-flex min-h-11 items-center">Sell</Link>
      <Link to="/earn" className="inline-flex min-h-11 items-center rounded-lg bg-[#ffd02c] px-3 font-bold text-[#102c48]">Earn on Beezio</Link>
      <Link to={user ? '/account' : '/auth/login'} className="inline-flex min-h-11 items-center font-semibold sm:ml-auto">{user ? 'Dashboard' : 'Sign In'}</Link>
    </nav>
  </header>;
}

type FrontDoorResolution=ReturnType<typeof useResolvedShoppingArea>;
export default function FrontDoorPage({resolution}: {resolution?: FrontDoorResolution} = {}) {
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
        <p className="mt-3 max-w-2xl text-base text-slate-700 sm:text-lg">Start with something you make, a local business, or an offer for your community.</p>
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
          <h2 className="text-xl font-bold">Bring your business online</h2>
          <p className="grow text-slate-700">Claim a free business page, share local specials and explore optional advertising. A product to sell online is not required.</p>
          <Link className="bz-button bz-button-gold" to="/sell">Explore business tools <ArrowRight aria-hidden="true" size={16} /></Link>
        </section>
      </div>
      <section id="community-partners" className="bz-panel my-5 scroll-mt-24 p-5 sm:p-7">
        <p className="bz-eyebrow">Beezio Main Street Community Partners</p>
        <h2 className="mt-2 text-2xl font-bold">Help your local community discover Main Street</h2>
        <p className="mt-3 max-w-3xl text-slate-700">Already run a Facebook group, local community page, or neighborhood network? Share local businesses, real offers and products using your existing free Beezio account. Invite shoppers and local businesses through your tracked link. No separate store, required posts, paid membership, or group access is needed.</p>
        <p className="mt-3 text-sm text-slate-600">Use your referral dashboard to see qualifying activity and payout history. Existing program terms apply; eligibility and rewards depend on qualifying sales, not signups. Earnings are not guaranteed. Disclose compensation and respect group rules. New advertising commissions are not part of this offer.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link className="bz-button bz-button-gold" to={user ? COMMUNITY_PARTNER_ACCOUNT_PATH : COMMUNITY_PARTNER_SIGNUP_PATH}>{user ? 'Open community partner tools' : 'Create free account'}</Link>
          {!user && <Link className="bz-button bz-button-outline" to={COMMUNITY_PARTNER_LOGIN_PATH}>Already have an account?</Link>}
          <Link className="bz-text-link" to="/legal/influencer-terms">Existing referral terms</Link>
        </div>
      </section>
      <ChamberInvitation />
      {user && <details className="bz-panel mt-5 p-4 text-sm">
        <summary className="cursor-pointer py-2 font-semibold">Existing account and referral tools</summary>
        <div className="flex flex-wrap gap-4"><Link className="bz-text-link" to="/business/invites">My referral tools</Link><Link className="bz-text-link" to="/legal/influencer-terms">Program terms</Link></div>
      </details>}
      {canPromote && <Link className="bz-text-link mt-4 inline-block" to="/affiliate/dashboard">Affiliate tools and earnings</Link>}
    </PublicLayout>;
  }
  if (pathname === '/sell' || pathname === '/sell/') {
    return <PublicLayout contentClassName="max-w-5xl">
      <h1 className="text-4xl font-bold">Beezio. It’s your store.</h1>
      <p className="my-4 text-slate-700">Bring your business online with a free storefront or basic directory listing. Set your prices, choose pickup or shipping, and reach shoppers near home and beyond. Standard checkout fees apply to sales.</p>
      <nav className="mb-4 flex flex-wrap gap-4" aria-label="Quick starts">
        <a className="bz-text-link" href="#business-plans">Compare business plans</a>
        <Link className="bz-text-link" to="/about#chambers">Chamber partnerships</Link>
        <Link className="bz-text-link" to="/join-business">Join Beezio for businesses</Link>
      </nav>
      <BusinessIndustryOptions />
      <div className="flex flex-wrap gap-4"><Link className="bz-text-link" to="/stores?scope=local">Find and claim an existing business</Link><Link className="bz-text-link" to="/sellers">Learn about free seller stores</Link><Link className="bz-text-link" to="/signup?intent=sell">Open a free storefront</Link></div>
      <Link className="mt-5 inline-block bz-text-link" to={user ? '/business/community' : '/signup?intent=community'}>My business isn’t listed yet</Link>
      <section id="business-plans" className="mt-8 scroll-mt-20 border-t pt-6" aria-labelledby="business-plans-heading">
        <h2 id="business-plans-heading" className="text-2xl font-bold">Business plans</h2>
        <p className="my-3">A basic directory listing and a seller storefront are free. Optional advertising and paid plans are separate; check the current plan and availability before choosing to pay. Applicable charges are shown before checkout.</p>
        <Link className="bz-button bz-button-outline" to="/pricing">View business pricing</Link>
        <Link className="mt-2 inline-block bz-text-link" to={user ? '/business/claims' : '/auth/login?audience=business&next=%2Fbusiness%2Fclaims'}>
          {user ? 'Manage my business plan' : 'Already have a business account? Sign in to manage your plan'}
        </Link>
      </section>
      <div className="mt-6"><ChamberInvitation /></div>
    </PublicLayout>;
  }
  return <TownFrontDoor resolution={resolution} />;
}

function TownFrontDoor({resolution}: {resolution?: FrontDoorResolution}) {
  const { user, profile } = useAuth();
  const [searchParams] = useSearchParams();
  const { hash } = useLocation();
  const navigate=useNavigate();
  const [devicePending,setDevicePending]=useState(false);
  const [deviceMessage,setDeviceMessage]=useState('');
  const useDeviceLocation=async()=>{
    if(devicePending)return;
    setDevicePending(true);setDeviceMessage('');
    try{
      const chosen=await getDeviceShoppingArea();
      if(!chosen){setDeviceMessage('Could not match your location to a published town. Choose your town or ZIP.');return;}
      // Only remember the opted-in town, not device coordinates or ZIP.
      const town={...chosen,zip:''};
      browseShoppingArea(town);saveShoppingArea(town);
      const params=new URLSearchParams(searchParams);
      params.set('city',town.city);params.set('state',town.state);params.delete('zip');
      navigate('/home?'+params.toString(),{replace:true});
    }catch{setDeviceMessage('Location unavailable. You can choose your town or ZIP instead.');}
    finally{setDevicePending(false);}
  };
  const ownResolution=useResolvedShoppingArea(searchParams, user ? profile : null, !resolution);
  const { area, approximate, estimatePending } = resolution || ownResolution;
  const search = searchParams.toString();
  const local = localFrontDoorLinks(area, search);
  const pilot = hash === '#site-index' ? undefined : resolvePilotTown(area?.city, area?.state);
  if (pilot) return <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    {approximate && area?.city && <p className="discovery-location-note">Showing results near {area.city}, {area.state}. Change your location anytime.</p>}
    <TownDirectoryPage key={pilot} homeTown={pilot} homeLocation={area || undefined} />
  </Suspense>;
  if (area?.city && area.state && hash !== '#site-index') return <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    {approximate && <p className="discovery-location-note">Showing results near {area.city}, {area.state}. Change your location anytime.</p>}
    <TownDirectoryPage key={area.state + ':' + area.city} homeLocation={area} />
  </Suspense>;
  return <div className="hm-page discovery-page discovery-front">
    <DiscoveryHeader area={area} showSectionLinks={false} />
    <div className="hm-wrap town-home-body">
      <section className="discovery-hero discovery-home-hero town-home-secondary-panel" aria-labelledby="discovery-home-title">
        <div className="main-street-front-copy"><h1 id="discovery-home-title">{MAIN_STREET_HEADLINE}</h1>
        <p className="main-street-tagline">{MAIN_STREET_TAGLINE}</p>
        <p>Find great deals. Discover local businesses. Shop independent sellers nationwide.</p>
        <div className="discovery-cta-row">
          <a className="discovery-button discovery-gold" href="#front-daily-deals">Explore Daily Deals</a>
          <Link className="discovery-button" to={local.town}>{area?.city ? 'Explore your town' : 'Choose your town'}</Link>
          {!area?.city&&<button type="button" className="discovery-button front-device-location" disabled={devicePending} onClick={()=>void useDeviceLocation()}>{devicePending?'Finding your town…':'Use my location'}</button>}
        </div>
        {!area?.city&&<p className="front-location-status">Only your chosen town is remembered. {deviceMessage&&<span role="alert">{deviceMessage}</span>}</p>}
        </div><figure className="main-street-front-photo"><img src={townHeroPhotos['homestead-fl'].url} alt={townHeroPhotos['homestead-fl'].alt}/><figcaption>Example Main Street · Homestead, FL · <a href={townHeroPhotos['homestead-fl'].source}>{townHeroPhotos['homestead-fl'].credit}</a> · <a href={townHeroPhotos['homestead-fl'].license}>License</a></figcaption></figure>
      </section>
      <section id="front-daily-deals" className="hm-shop main-street-front-deals" aria-label="Daily Deals">
        <TownSavingsFallback area={area} home/>
      </section>
      {approximate && area?.city && <p className="discovery-location-note">Showing results near {area.city}, {area.state}.</p>}
      {!area?.city&&!estimatePending && <p className="discovery-location-note">Showing national savings. Choose your town or ZIP to explore a published local edition. <Link className="discovery-text-link" to={local.town}>Choose town</Link></p>}
      {area?.city && <Suspense fallback={<p className="mt-4 text-sm" role="status">Loading local highlights…</p>}>
        <TownHomePreview key={`${area.state}:${area.city}`} location={area} />
      </Suspense>}
      {!area?.city && <section className="main-street-home-section" aria-labelledby="front-featured"><div className="hm-section-heading"><h2 id="front-featured">Find local businesses</h2></div><p>Choose your town to discover its shops, restaurants and local features.</p><Link className="discovery-button discovery-gold" to={local.town}>Choose your town</Link></section>}
      <section className="main-street-home-section" aria-labelledby="front-shop-local">
        <div className="hm-section-heading"><h2 id="front-shop-local">Shop Local</h2><Link className="discovery-text-link" to={local.town}>Find local stores</Link></div>
        <p>Find independent shops close to home, or browse products from sellers across America.</p>
        <div className="discovery-cta-row mt-2"><Link className="discovery-button discovery-gold" to={localFrontDoorScopePath('nationwide', area, search)}>Browse the marketplace</Link><Link className="discovery-button" to={localFrontDoorSignupPath('sell', area, search)}>Open a free store</Link></div>
        <TownHomeProductRail area={area} marketplacePath={localFrontDoorScopePath('nationwide', area, search)} />
      </section>
      <section className="main-street-home-section" aria-labelledby="front-things">
        <div className="hm-section-heading"><h2 id="front-things">Explore your town</h2></div>
        <div className="main-street-guide-grid">
          {[[ 'Restaurants', 'restaurants', 'Find a new favorite nearby' ],[ 'Things to Do','things','Explore local attractions' ],[ 'Events','events','See what’s happening' ],[ 'Local services','services','Meet local professionals' ],[ 'Business directory','directory','Find businesses near you' ]].map(([label,key,desc])=><Link key={key} to={key === 'things' ? '/national-deals#travel-deals' : localFrontDoorCategoryPath(key, area, search) || local.town}><strong>{label}</strong><small>{desc}</small></Link>)}
        </div>
      </section>
      <footer className="main-street-home-footer" aria-label="Beezio information">
        <div><strong>Shop Local. Sell Everywhere.</strong><p>Give your Main Street business a free online storefront.</p></div>
        <nav aria-label="Business and partner resources"><Link to={localFrontDoorSignupPath('sell', area, search)}>Open a free store</Link><Link to={localFrontDoorSignupPath('community', area, search)}>List your business free</Link><Link to="/earn">Earn on Beezio</Link><Link to="/about#chambers">Chamber partnerships</Link><Link to="/about">About Beezio</Link></nav>
      </footer>
    </div>
  </div>;
}
