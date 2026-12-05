import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useAuth } from '../contexts/AuthContextMultiRole';

const doors = [
  ['Shop Local & National', '/marketplace', 'Browse your town, your state, or sellers across the country.'],
  ['List & Sell Free', '/sell', 'Start with a free local business listing. No card required.'],
  ['Earn 50% Referrals', '/earn', 'Earn 50% on qualifying Beezio directory subscription payments.'],
] as const;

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

export function EntryHeader() {
  const { user } = useAuth();
  return <header className="border-b border-slate-200 bg-white">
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
    return <PublicLayout contentClassName="max-w-3xl">
      <h1 className="text-4xl font-bold">Earn 50% on qualifying subscriptions</h1>
      <p className="my-5 max-w-xl text-lg">Share Beezio with local shops. When a qualifying referral pays for Growth or Dominance, eligible promoters can earn 50% of qualifying subscription payments, including qualifying renewals. Free claims, outside transactions, and posting listings don’t pay a commission.</p>
      <p className="mb-5 text-sm text-slate-600">Eligible commissions are subject to a hold and the program’s payout rules. Earnings aren’t guaranteed.</p>
      <Link className="bz-button bz-button-gold" to={user ? '/business/invites' : '/signup?role=influencer'}>Get My Referral Link</Link>
      <Link className="ml-4 bz-text-link" to="/referrals">How referrals work</Link>
    </PublicLayout>;
  }
  if (pathname === '/sell' || pathname === '/sell/') {
    const picks = [
      ['Local Business Directory', '/stores?scope=local', 'Find and claim your existing business for free.'],
      ['Product Storefront', '/sellers', 'See how storefronts and product selling work.'],
      ['Real Estate', '/business/listings?kind=property', 'Manage listings as a real estate professional.'],
      ['Auto Dealership', '/business/listings?kind=vehicle', 'Manage vehicle listings for your dealership.'],
    ] as const;
    return <PublicLayout contentClassName="max-w-5xl">
      <h1 className="text-4xl font-bold">List &amp; Sell Free</h1>
      <p className="my-4 text-slate-700">Choose how you want to get started. A basic directory listing is free and needs no credit card.</p>
      <div className="grid gap-3 sm:grid-cols-2">{picks.map(([label, path, description]) => <Link key={label} to={path} className="bz-panel block p-5 hover:border-amber-500"><h2 className="text-xl font-bold">{label}</h2><p className="mt-2">{description}</p></Link>)}</div>
      <Link className="mt-5 inline-block bz-text-link" to={user ? '/business/community' : '/signup?intent=community'}>My business isn’t listed yet</Link>
    </PublicLayout>;
  }
  return <PublicLayout contentClassName="max-w-6xl">
    <section className="py-5 sm:py-12" aria-labelledby="beezio-front-door">
      <h1 id="beezio-front-door" className="text-4xl font-bold tracking-tight sm:text-6xl">Shop Local, Sell Everywhere.</h1>
      <nav aria-label="Get started on Beezio" className="mt-7 grid gap-3 sm:grid-cols-3">
        {doors.map(([label, path, description]) => <Link key={path} to={path} className="group rounded-2xl border border-slate-300 bg-white p-5 shadow-sm hover:border-amber-600 focus-visible:outline-amber-600"><span className="text-xl font-bold">{label} <span aria-hidden="true">→</span></span><span className="mt-2 block text-sm text-slate-700">{description}</span></Link>)}
      </nav>
      <Link to="/home" className="mt-6 inline-block bz-text-link">Explore what’s happening around town</Link>
    </section>
  </PublicLayout>;
}
