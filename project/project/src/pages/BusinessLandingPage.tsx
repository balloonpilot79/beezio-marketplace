import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import BusinessStartOptions from '../components/BusinessStartOptions';
import ChamberInvitation from '../components/ChamberInvitation';
import { MAIN_STREET_TAGLINE } from '../../shared/mainStreetBrand';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { COMMUNITY_PARTNER_ACCOUNT_PATH, COMMUNITY_PARTNER_LOGIN_PATH, COMMUNITY_PARTNER_SIGNUP_PATH } from '../utils/communityPartner';
import { paymentsAvailable } from '../utils/freeHostingSignup';

type Audience = 'seller' | 'overview' | 'affiliate' | 'influencer';
export default function BusinessLandingPage({ audience }: { audience: Audience }) {
  const { user } = useAuth();
  if (audience === 'influencer') {
    return <PublicLayout contentClassName="max-w-5xl space-y-5">
      <header className="rounded-2xl bg-[#102c48] p-6 text-white sm:p-9">
        <p className="font-semibold text-amber-300">{MAIN_STREET_TAGLINE}</p>
        <h1 className="mt-3 text-3xl font-bold">One free account. One personal referral link.</h1>
        <p className="mt-3">Invite shoppers and businesses to discover Beezio in any town. Use your existing account, or create one free account. No separate store, membership charge, inventory, team or territory is required.</p>
      </header>
      <section className="bz-panel space-y-4 p-5">
        <h2 className="text-xl font-bold">Get your invite link and see your referral activity</h2>
        <div className="flex flex-wrap gap-3">
          <Link to={user ? COMMUNITY_PARTNER_ACCOUNT_PATH : COMMUNITY_PARTNER_SIGNUP_PATH} className="bz-button bz-button-gold">{user ? 'Open referral tools' : 'Create free account'}</Link>
          {!user && <Link to={COMMUNITY_PARTNER_LOGIN_PATH} className="bz-button bz-button-outline">Sign in to your account</Link>}
        </div>
        {!paymentsAvailable && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-slate-800">Marketplace checkout is paused. Invite links can be used now; no new marketplace payment rewards are earned while checkout is paused.</p>}
        <p className="text-sm text-slate-700">Any compensation depends on actual eligible completed transactions under the program rules, not clicks, introductions or signups. Refunds, chargebacks and disputes can reduce or delay rewards. No earnings are guaranteed and no new advertising referral rewards are offered here.</p>
        <div className="flex flex-wrap gap-3">
          <Link to="/legal/influencer-terms" className="bz-text-link">Referral program terms</Link>
          <Link to="/legal/payout-policy" className="bz-text-link">Payout policy</Link>
          <Link to="/earn#community-partners" className="bz-text-link">Community partner information</Link>
        </div>
      </section>
      <Link to="/sell" className="bz-button bz-button-outline">Discover free business pages and stores</Link>
    </PublicLayout>;
  }
  if (audience === 'affiliate') {
    return <PublicLayout contentClassName="max-w-5xl space-y-5">
      <header className="rounded-2xl bg-[#102c48] p-6 text-white sm:p-9">
        <p className="font-semibold text-amber-300">{MAIN_STREET_TAGLINE}</p>
        <h1 className="mt-3 text-3xl font-bold">Existing account and program information</h1>
        <p className="mt-3">Beezio's current focus is connecting Main Street businesses and local shoppers. Existing account tools and applicable program terms remain available.</p>
      </header>
      <section className="bz-panel space-y-4 p-5">
        <h2 className="text-xl font-bold">Already have an account?</h2>
        <div className="flex flex-wrap gap-3">
          <Link to="/auth/login?audience=business&next=%2Fbusiness" className="bz-button bz-button-gold">Sign in</Link>
          <Link to="/legal/partner-terms" className="bz-text-link">Product promotion terms</Link>
          <Link to="/legal/influencer-terms" className="bz-text-link">Referral program terms</Link>
          <Link to="/legal/payout-policy" className="bz-text-link">Payout policy</Link>
        </div>
      </section>
      <Link to="/sell" className="bz-button bz-button-outline">Discover free business pages and stores</Link>
    </PublicLayout>;
  }
  return <PublicLayout contentClassName="max-w-5xl space-y-6">
    <header className="rounded-2xl bg-[#102c48] p-6 text-white sm:p-9">
      <p className="font-semibold text-amber-300">{MAIN_STREET_TAGLINE}</p>
      <h1 className="mt-3 text-3xl font-bold sm:text-5xl">{audience === 'seller' ? 'Beezio. It’s your store.' : 'Every Main Street. One Marketplace.'}</h1>
      <p className="mt-3 text-lg text-slate-100">Find local businesses, products and specials. Independent merchants get a free basic directory page or storefront, plus the option to advertise locally and sell to customers near home or nationwide.</p>
      <div className="mt-5 flex flex-wrap gap-3"><Link className="bz-button bz-button-gold" to="/sell">List your business free</Link><Link className="bz-button bz-button-outline" to="/marketplace">Shop the marketplace</Link></div>
    </header>
    <div className="grid gap-4 sm:grid-cols-3">
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">Get discovered</h2><p className="mt-2">Claim or create your own free business page. Share hours, contact information, menus and local specials.</p></section>
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">Sell your products</h2><p className="mt-2">Build your own storefront, list products and manage fulfillment. Local products are discoverable in town; shippable products can reach the nationwide marketplace.</p></section>
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">Advertise locally</h2><p className="mt-2">Choose optional promotion when available. You don't need an online product to feature a business or offer a local deal.</p><Link className="bz-text-link mt-3 inline-block" to="/pricing">Pricing and availability</Link></section>
    </div>
    <BusinessStartOptions />
    <section className="bz-panel p-5"><h2 className="text-xl font-bold">Free to start</h2><p className="mt-2">Basic business profiles and storefronts are free. Applicable checkout costs, shipping and taxes are shown before a purchase. Optional paid promotion is separate.</p><Link className="bz-text-link mt-3 inline-block" to="/faq/storefronts">Storefront setup guide</Link></section>
    <ChamberInvitation />
  </PublicLayout>;
}
