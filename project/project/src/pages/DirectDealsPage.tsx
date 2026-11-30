import { Link } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { describeOfferFulfillment } from '../utils/marketplaceOffers';

export default function DirectDealsPage() {
  const { offers, error, retry } = useMarketplaceOffers('direct-deals');
  return (
    <PublicLayout>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Direct Deals</h1>
      <p className="mt-4 text-slate-600">Shop featured prices from Beezio businesses.</p>
      <nav aria-label="Shop local" className="mt-4 flex flex-wrap gap-4">
        <Link className="bz-text-link" to="/stores">Business Directory</Link>
        {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && (
          <Link className="bz-text-link" to="/restaurant-specials">Restaurant Specials</Link>
        )}
      </nav>
      {error ? <p role="alert" className="mt-8">Couldn’t load deals. <button className="underline" onClick={retry}>Try again</button></p> :
        !offers ? <p role="status" className="mt-8">Loading deals…</p> :
        !offers.length ? <p className="mt-8 text-slate-600">There are no active direct deals right now.</p> :
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {offers.map(offer => {
            const image = resolveProductImageFromList(offer.images);
            return (
              <li key={offer.id} className="bz-panel overflow-hidden">
                {image && <img src={image} alt="" loading="lazy" className="h-52 w-full bg-slate-50 object-contain" />}
                <div className="p-5">
                  <p className="text-sm text-slate-600">{offer.seller}</p>
                  <h2 className="mt-1 text-xl font-semibold">{offer.title}</h2>
                  <p className="mt-2 text-sm text-slate-600">{describeOfferFulfillment(offer.fulfillment)}</p>
                  <p className="mt-3 font-semibold">{formatMoneyDisplay(offer.price)}</p>
                  <Link className="bz-text-link mt-3" to={`/product/${offer.id}`}>View deal <span className="sr-only">for {offer.title}</span></Link>
                </div>
              </li>
            );
          })}
        </ul>}
    </PublicLayout>
  );
}
