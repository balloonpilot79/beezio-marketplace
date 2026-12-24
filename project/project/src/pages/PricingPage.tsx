import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { launchPromotionRates, launchListingRate, formatLaunchDollars } from '../utils/approvedLaunchRates';
import IntroductoryPromotionPreview from '../components/IntroductoryPromotionPreview';
import { useAuth } from '../contexts/AuthContextMultiRole';

export default function PricingPage() {
  const { user } = useAuth();
  return <PublicLayout contentClassName="max-w-5xl space-y-5">
    <header className="rounded-2xl bg-[#142b42] p-6 text-white sm:p-9">
      <p className="text-sm font-bold uppercase tracking-widest text-amber-300">Every Main Street. One Marketplace.</p>
      <h1 className="mt-3 text-3xl font-extrabold sm:text-5xl">Your business. Your store.</h1>
      <p className="mt-3 max-w-2xl text-lg text-slate-100">Start with a free storefront or basic directory listing. Choose additional visibility only when it makes sense for your business.</p>
    </header>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="bz-panel p-5"><p className="font-bold text-amber-800">Start free</p><h2 className="mt-2 text-xl font-bold">Storefront &amp; basic business page</h2><p className="mt-2">Create your own page, list products and choose local pickup or shipping where available. Customers can discover your business locally and shop across the marketplace.</p><Link to="/sell#business-types" className="bz-button bz-button-gold mt-4">Choose your business type</Link></section>
      <section className="bz-panel p-5"><p className="font-bold text-amber-800">When a sale happens</p><h2 className="mt-2 text-xl font-bold">Marketplace checkout</h2><p className="mt-2">Set your asking price. Applicable checkout and payment processing fees, shipping and taxes are shown before the order is placed. PayPal is used for payments.</p></section>
      <section className="bz-panel p-5"><p className="font-bold text-amber-800">Optional</p><h2 className="mt-2 text-xl font-bold">Local promotion &amp; business plans</h2><p className="mt-2">Choose a time-limited placement or a monthly package. The nationwide launch rate card is below. Individual sample offers may have a fee waived. Payment is not open for these new offers yet.</p></section>
      <section className="bz-panel p-5"><p className="font-bold text-amber-800">Industry-specific options</p><h2 className="mt-2 text-xl font-bold">Property, vehicles &amp; rentals</h2><p className="mt-2">Real estate, private home, rental and dealership listing terms are separate from optional business plans. The approved launch allowance is five active listing slots, reusable when a listing comes down. Choose a monthly listing-space tier at the same rate nationwide; there is no checkout charge each time you add or replace a listing. Existing listing terms remain in effect until the new schedule is available.</p></section>
    </div>
    <IntroductoryPromotionPreview />
    <section className="bz-panel space-y-4 p-5">
      <header><p className="text-xs font-bold uppercase tracking-wider text-amber-800">Nationwide launch rate card</p><h2 className="mt-1 text-2xl font-bold">One price in every town</h2><p className="text-sm text-slate-600">PayPal processing included in the listed prices. Applicable taxes, if any, are disclosed before payment.</p></header>
      <ul className="divide-y divide-slate-200">{launchPromotionRates.map(rate => <li key={rate.key} className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div><strong>{rate.name} · {rate.termLabel}</strong><p className="text-sm text-slate-600">{rate.note}</p></div><span className="text-2xl font-bold text-slate-900">{formatLaunchDollars(rate.cents)}</span>
      </li>)}</ul>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4"><h3 className="text-lg font-bold">Homes, rentals, Airbnbs and vehicles</h3><p className="mt-1 text-sm">Your first <strong>{launchListingRate.freeActiveSlots} active listing slots are always free</strong>. Remove or sell a listing and reuse its slot. Choose one monthly listing-space plan, not a separate fee on each listing or classified sale.</p><ul className="mt-3 divide-y divide-amber-200 text-sm"><li className="flex items-center justify-between gap-3 py-2"><span>1–{launchListingRate.freeActiveSlots} active listings</span><strong>Free</strong></li><li className="flex items-center justify-between gap-3 py-2"><span>{launchListingRate.freeActiveSlots+1}–{launchListingRate.maxStandardActiveSlots} active listings</span><strong>{formatLaunchDollars(launchListingRate.standardMonthlyCents)}/month</strong></li><li className="flex items-center justify-between gap-3 py-2"><span>{launchListingRate.maxStandardActiveSlots+1}+ active listings (unlimited)</span><strong>{formatLaunchDollars(launchListingRate.unlimitedMonthlyCents)}/month</strong></li></ul><p className="mt-3 text-sm">One monthly plan payment; add, remove or replace listings within its capacity without per-listing PayPal transactions. These optional listing-space memberships are separate from Marketplace product checkout.</p></div>
    </section>
    <p className="rounded-xl bg-amber-50 p-4 text-sm text-slate-700"><strong>New launch rates are approved; purchases are not open yet.</strong> Existing approved subscriptions and orders remain under their current terms. No new recurring payment is required to create a basic storefront.</p>
    <Link className="bz-text-link" to={user ? '/business/claims' : '/auth/login?audience=business&next=%2Fbusiness%2Fclaims'}>Manage an existing business plan</Link>
  </PublicLayout>;
}
