import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import config from '../../shared/commercePilot.json';

type Product = { id: string; title: string; image: string; buyerPriceCents: number; origin: { city: string; state: string } | null; shipping: { amountCents: number }; productUrl: string };
type Snapshot = { products: Product[] };
const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export default function StaticTownProducts({ area }: { area: { city: string; state: string } | null }) {
  const town = config.towns.find(t => t.city.toLowerCase() === area?.city?.trim().toLowerCase() && t.state === area?.state?.toUpperCase());
  const slug = town?.slug;
  const [snapshot, setSnapshot] = useState<{ slug: string; data: Snapshot }>();
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    fetch('/commerce-static/towns/' + slug + '.json', { signal: controller.signal })
      .then(response => { if (!response.ok) throw Error('Snapshot unavailable'); return response.json(); })
      .then(data => { if (!controller.signal.aborted && Array.isArray(data.products)) setSnapshot({ slug, data }); })
      .catch(() => {});
    return () => controller.abort();
  }, [slug]);
  if (!town) return null;
  const products = snapshot?.slug === slug ? snapshot.data.products.slice(0, 4) : [];
  return <section className="my-6 min-w-0" aria-label="Shop Local Products That Ship Nationwide">
    <h2 className="text-lg font-bold">Shop Local Products That Ship Nationwide</h2>
    {products.length > 0 ? <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {products.map(p => <a key={p.id} href={'/product/' + encodeURIComponent(p.id)} className="min-w-0 rounded-xl border bg-white p-2">
        {p.image && <img src={p.image} alt="" loading="lazy" className="h-24 w-full object-contain" />}
        <h3 className="break-words text-sm font-semibold">{p.title}</h3>
        <p className="text-sm">{money(p.buyerPriceCents)}</p>
        <p className="text-xs">{p.shipping.amountCents === 0 ? 'Free shipping' : money(p.shipping.amountCents) + ' shipping'}</p>
        {p.origin && <p className="break-words text-xs">Ships from {p.origin.city}, {p.origin.state}</p>}
      </a>)}
    </div> : <p className="mt-2 text-sm text-slate-600">Explore products from independent sellers nationwide.</p>}
    <div className="mt-3 flex flex-wrap gap-3 text-sm">
      <a className="underline" href={'/shop-local/' + town.stateSlug}>Shop Iowa products</a>
      <Link className="underline" to="/marketplace?area=nationwide">Shop nationwide</Link>
      <a className="underline" href={'/sell/' + town.slug}>Sell your products</a>
    </div>
  </section>;
}
