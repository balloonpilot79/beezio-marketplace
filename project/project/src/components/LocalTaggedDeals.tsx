import { Link } from 'react-router-dom';
import { localDealLabels, type LocalDealTag } from '../../shared/localDealTags';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { usePublicStores, type PublicStore } from '../hooks/usePublicStores';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { categorizedTownDeals, forLocalDealTag } from '../utils/taggedLocalDeals';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { describeOfferFulfillment } from '../utils/marketplaceOffers';
import BusinessActivityCards from './BusinessActivityCards';

export default function LocalTaggedDeals({ location, tag, stores, excludeProductIds = [] }: {
  location: DirectoryLocation; tag: LocalDealTag; stores?: PublicStore[]; excludeProductIds?: string[];
}) {
  const fallback = usePublicStores(stores === undefined);
  const directory = stores ?? fallback.stores;
  const activity = useBusinessActivity('deals', location.state);
  const marketplace = useMarketplaceOffers('direct-deals');
  const matches = forLocalDealTag(categorizedTownDeals(location, activity.rows, marketplace.offers ?? [], directory), tag);
  const posts = matches.posts.filter(row => !row.product_id || !excludeProductIds.includes(row.product_id)).slice(0, 3);
  const products = matches.products.filter(offer => !excludeProductIds.includes(offer.id)).slice(0, Math.max(0, 3 - posts.length));
  if (!posts.length && !products.length) return null;
  return <section className="my-6 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-5" aria-label={`Local deals for ${localDealLabels[tag]}`}>
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl font-bold">Local deals in {location.city}</h2>
      <Link className="underline" to={withDirectoryLocation('/deals?tag=' + tag, location)}>See all deals in {localDealLabels[tag]}</Link>
    </div>
    {posts.length > 0 && <BusinessActivityCards rows={posts} stores={directory} location={location} home />}
    {products.length > 0 && <ul className="grid gap-2 sm:grid-cols-3">
      {products.map(offer => <li className="bz-panel p-3" key={offer.id}>
        <Link className="font-semibold underline" to={withDirectoryLocation('/product/' + encodeURIComponent(offer.id), location)}>{offer.title}</Link>
        <p>{formatMoneyDisplay(offer.price)}</p>
        <p className="text-sm text-slate-600">{describeOfferFulfillment(offer.fulfillment)}</p>
      </li>)}
    </ul>}
  </section>;
}
