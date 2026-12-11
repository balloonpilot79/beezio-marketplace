import { useState } from 'react';
import { currentNationalCoupons, currentReviewedTown } from '../components/daytonaMarket.js';
import { TownSpecials, useTownSpecials } from '../components/TownSpecials';
import { localDealLabels, readLocalDealTag } from '../../shared/localDealTags';
import { categorizedTownDeals, forLocalDealTag } from '../utils/taggedLocalDeals';
import FollowBusinessButton from '../components/FollowBusinessButton';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { useShoppingArea } from '../hooks/useShoppingArea';
import { usePublicStores } from '../hooks/usePublicStores';
import { useBusinessActivity } from '../hooks/useBusinessActivity';
import { directoryPriority, withDirectoryLocation } from '../utils/directoryLocation';
import { allowsProductDistribution } from '../../shared/marketplaceDistribution';
import { matchesOfferArea } from '../../shared/marketplaceOffers';
import ActivityShareButton from '../components/ActivityShareButton';
import BusinessActivityCards from '../components/BusinessActivityCards';
import PublicLayout from '../components/layout/PublicLayout';
import { useMarketplaceOffers } from '../hooks/useMarketplaceOffers';
import { resolveProductImageFromList } from '../utils/imageHelpers';
import { formatMoneyDisplay } from '../utils/moneyDisplay';
import { describeOfferFulfillment } from '../utils/marketplaceOffers';

export default function DirectDealsPage() {
  const { offers, error, retry } = useMarketplaceOffers('direct-deals');
  const [params] = useSearchParams();
  const [shared, setShared] = useState('');
  const coupon = params.get('coupon');
  const nationalCoupons = currentNationalCoupons();
  async function shareCoupon(id: string, title: string) {
    const url = new URL('/deals', window.location.origin);
    url.searchParams.set('coupon', id);
    const text = title + '\n\nCome to Beezio. Shop Local, Sell Everywhere.';
    try {
      if (navigator.share) await navigator.share({ title, text, url: url.href });
      else { await navigator.clipboard.writeText(text + '\n' + url.href); setShared(id); }
    } catch (error) { if (!(error instanceof Error && error.name === 'AbortError')) setShared('unavailable'); }
  }
  const { user, profile } = useAuth();
  const location = useShoppingArea(params, user ? profile : null);
  const town = location?.city ? { city: location.city, state: location.state } : null;
  const specials = useTownSpecials(town);
  const activity = useBusinessActivity('deals', location?.state);
  const { stores } = usePublicStores();
  const tag = location?.city ? readLocalDealTag(params.get('tag')) : undefined;
  const reviewedTown = town && (!tag || tag === 'restaurants') ? currentReviewedTown(town.city, town.state) : null;
  const editorialOffers = reviewedTown?.localDeals ?? [];
  const tagged = location?.city && tag ? forLocalDealTag(categorizedTownDeals(location, activity.rows, offers ?? [], stores), tag) : null;
  const localDeals = (tagged?.posts ?? activity.rows.filter(row => !location?.city || directoryPriority(row, location, null).rank === 0)).slice(0, 100);
  const activeOffers = offers?.filter(offer => {
    const fulfillment = offer.fulfillment;
    const origin = 'region' in fulfillment ? fulfillment.region :
      { city: fulfillment.city, state: fulfillment.state, zip: fulfillment.zipCodes[0] };
    return !offer.distribution_scope || allowsProductDistribution(
      offer.distribution_scope, origin, location, location?.city ? 'local' : 'nationwide',
      fulfillment.kind === 'pickup' || fulfillment.kind === 'restaurant',
    );
  });
  const visibleOffers = activeOffers ? (tagged?.products ?? activeOffers.filter(
    offer => !location?.city || matchesOfferArea(offer.fulfillment, location, 'local')
  )).filter(offer => activeOffers.some(active => active.id === offer.id)) : undefined;
  return (
    <PublicLayout>
      {location?.city && <p className="bz-eyebrow">{location.city}, {location.state}</p>}
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Direct Deals</h1>
      <p className="mt-4 text-slate-600">Shop featured prices from Beezio businesses.</p>
      <nav aria-label="Shop local" className="mt-4 flex flex-wrap gap-4">
        <Link className="bz-text-link" to={withDirectoryLocation("/stores", location)}>Business Directory</Link>
        <Link className="bz-text-link" to="/sell">Post a deal or compare business plans</Link>

        {import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' && (
          <Link className="bz-text-link" to={withDirectoryLocation("/restaurant-specials", location)}>Restaurant Specials</Link>
        )}
      </nav>
      {location?.city && <nav aria-label="Filter local deals" className="mt-4 flex flex-wrap gap-2">
        {[['', 'All deals'], ...Object.entries(localDealLabels)].map(([key, label]) =>
          <Link className="inline-flex min-h-11 items-center rounded-md border px-3 aria-[current=page]:bg-amber-100"
            key={key} aria-current={(tag ?? '') === key ? 'page' : undefined}
            to={withDirectoryLocation(key ? '/deals?tag=' + key : '/deals', location)}>{label}</Link>)}
      </nav>}
      {location?.city && <div className="mt-4"><FollowBusinessButton city={location.city} state={location.state} /></div>}
      {reviewedTown && editorialOffers.length > 0 && <section className="mt-8" aria-labelledby="reviewed-town-offers">
        <h2 id="reviewed-town-offers" className="text-2xl font-bold">Local Deals in {town?.city}</h2>
        <p className="mt-1 text-sm text-slate-600">These offers come from the businesses. Use the offer at the business, not through Beezio checkout.</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {editorialOffers.map(offer => <li key={offer.id} className="bz-panel p-4">
            <p className="font-semibold text-slate-700">{offer.merchant}</p>
            <h3 className="text-xl font-bold">{offer.offer}</h3>
            <p className="mt-1 text-sm font-medium">{offer.sub}</p>
            <p className="my-2 text-sm text-slate-600">{offer.terms}</p>
            <div className="flex flex-wrap items-center gap-3">
              <a className="bz-text-link inline-flex min-h-11 items-center" href={offer.url} target="_blank" rel="noopener noreferrer">See business offer</a>
              <ActivityShareButton compact path={reviewedTown.path + '?offer=' + encodeURIComponent(offer.id)} title={offer.offer} />
            </div>
          </li>)}
        </ul>
      </section>}
      {(!tag || coupon) && nationalCoupons.length > 0 && <section className="mt-8" aria-labelledby="national-coupons">
        <h2 id="national-coupons" className="text-2xl font-bold">National Fast-Food Deals</h2>
        <p className="mt-1 text-sm text-slate-600">Check your location before ordering. These offers aren’t sold through Beezio.</p>
        {coupon && !nationalCoupons.some(offer => offer.id === coupon) && <p className="mt-2">That offer is no longer listed. Here’s what’s available now.</p>}
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...nationalCoupons].sort((a, b) => Number(b.id === coupon) - Number(a.id === coupon)).map(offer => (
            <li id={'coupon-' + offer.id} key={offer.id} className="bz-panel p-4">
              <p className="font-semibold text-slate-700">{offer.merchant}</p>
              <h3 className="text-xl font-bold">{offer.offer}</h3>
              <p className="my-2 text-sm text-slate-600">{offer.terms}</p>
              <div className="flex flex-wrap items-center gap-3">
                <a className="bz-text-link inline-flex min-h-11 items-center" href={offer.url}>View official offer</a>
                <button type="button" className="min-h-11 rounded-md border px-3" onClick={() => void shareCoupon(offer.id, offer.offer + ' at ' + offer.merchant)}>
                  {shared === offer.id ? 'Copied' : 'Share deal'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        {shared === 'unavailable' && <p role="status" className="mt-2">Couldn’t share this deal from your browser.</p>}
      </section>}
      {town && !tag && <div className="mt-8"><TownSpecials {...town} specials={specials} /></div>}
      {localDeals.length > 0 && <section className="mt-8 space-y-4">
        <h2 className="text-2xl font-bold">Today’s deals</h2>
        <BusinessActivityCards rows={localDeals} stores={stores} location={location} />
      </section>}
      {error ? <p role="alert" className="mt-8">Couldn’t load deals. <button className="underline" onClick={retry}>Try again</button></p> :
        !visibleOffers ? <p role="status" className="mt-8">Loading deals…</p> :
        !visibleOffers.length ? editorialOffers.length || localDeals.length || activity.loading || (!tag && (specials.active.length || specials.next)) ? null : <p className="mt-8 text-slate-600">
          {activity.failed ? 'Couldn’t load today’s deals.' : location?.city ? `No active deals${tag ? ' under ' + localDealLabels[tag] : ''} in ${location.city} right now.` : 'There are no active direct deals right now.'}
        </p> :
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleOffers.map(offer => {
            const image = resolveProductImageFromList(offer.images);
            return (
              <li key={offer.id} className="bz-panel overflow-hidden">
                {image && <img src={image} alt="" loading="lazy" className="h-52 w-full bg-slate-50 object-contain" />}
                <div className="p-5">
                  <p className="text-sm text-slate-600">{offer.seller}</p>
                  <h2 className="mt-1 text-xl font-semibold">{offer.title}</h2>
                  <p className="mt-2 text-sm text-slate-600">{describeOfferFulfillment(offer.fulfillment)}</p>
                  <p className="mt-3 font-semibold">{formatMoneyDisplay(offer.price)}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Link className="bz-text-link" to={withDirectoryLocation(`/product/${offer.id}`, location)}>View deal <span className="sr-only">for {offer.title}</span></Link>
                    <ActivityShareButton path={`/product/${offer.id}`} title={offer.title} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>}
    </PublicLayout>
  );
}
