import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import ChamberInvitation from '../components/ChamberInvitation';
import { MAIN_STREET_HEADLINE, MAIN_STREET_TAGLINE } from '../../shared/mainStreetBrand';

export default function AboutPage() {
  return <PublicLayout contentClassName="max-w-5xl space-y-6">
    <header className="rounded-2xl bg-[#102c48] p-6 text-white sm:p-9">
      <p className="text-sm font-bold uppercase tracking-widest text-amber-300">About Beezio</p>
      <h1 className="mt-3 text-3xl font-bold sm:text-5xl">{MAIN_STREET_HEADLINE}</h1>
      <p className="mt-3 text-xl font-semibold text-amber-300">{MAIN_STREET_TAGLINE}</p>
      <p className="mt-4 text-lg text-slate-100">We're building a connected network where independent businesses are discovered in their own communities and can reach shoppers across America.</p>
    </header>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">Your town at your fingertips</h2><p className="mt-3">Discover local shops, restaurant menus, current deals, events and services. Shop local products or explore the nationwide marketplace.</p><Link className="bz-button bz-button-gold mt-4" to="/site-index">Explore your town</Link></section>
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">Your business. Your store.</h2><p className="mt-3">Claim or create a free basic business page, share local offers, and open your own storefront. Set prices and pickup or shipping options. Products that can ship may reach shoppers nationwide.</p><Link className="bz-button bz-button-gold mt-4" to="/sell">List your business free</Link></section>
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">Local advertising</h2><p className="mt-3">Businesses can promote a daily deal, a restaurant special or their business itself. A product for sale is not required. Optional paid placements are separate from your free basic page.</p><Link className="bz-text-link mt-4 inline-block" to="/pricing">View pricing and availability</Link></section>
      <section className="bz-panel p-5"><h2 className="text-xl font-bold">One national marketplace</h2><p className="mt-3">Shop from independent merchants by name and see the product price, fulfillment option and applicable taxes before paying. The merchant manages their products and fulfillment.</p><Link className="bz-text-link mt-4 inline-block" to="/marketplace">Shop the marketplace</Link></section>
    </div>
    <section className="bz-panel p-5"><h2 className="text-xl font-bold">Coming to your town soon</h2><p className="mt-2">We're growing town by town. If local products and deals are still being added in your area, explore the directory and shop nationwide in the meantime.</p></section>
    <ChamberInvitation />
  </PublicLayout>;
}
