import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ActivityShareButton from '../components/ActivityShareButton';
import TownSavingsFallback, { OfficialOfferQR } from '../components/TownSavingsFallback';
import { currentNationalCoupons } from '../components/daytonaMarket.js';
import PublicLayout from '../components/layout/PublicLayout';
import { nationalCouponArt } from '../utils/reviewedDealPhoto';

export default function NationalDealsPage() {
  const [params] = useSearchParams();
  const coupon = params.get('coupon');
  const [brokenArt, setBrokenArt] = useState<Set<string>>(() => new Set());
  const markArtBroken = (id: string) => setBrokenArt(previous => new Set(previous).add(id));
  const offers = currentNationalCoupons().flatMap(offer => {
    const art = nationalCouponArt(offer.id);
    return art ? [{ ...offer, art }] : [];
  });
  const sortedOffers = offers.sort((a, b) => Number(b.id === coupon) - Number(a.id === coupon));
  return <PublicLayout>
    <nav aria-label="Deal categories" className="mb-4 flex flex-wrap gap-4">
      <Link className="bz-text-link" to="/deals">Browse Direct Deals</Link>
      <Link className="bz-text-link" to="/marketplace">Shop Beezio Marketplace</Link>
    </nav>
    <h1 id="national-coupons" className="text-3xl font-bold tracking-tight sm:text-5xl">National & Regional Savings</h1>
    <p className="mt-3 text-slate-600">Find official restaurant offers, fuel price sources, retail ads and things to do. Redeem offers with the merchant, not through Beezio. Check terms and participating locations. Photos are representative.</p>
    {coupon && !offers.some(offer => offer.id === coupon) && (
      <p role="status" className="mt-4">That offer is no longer listed. {offers.length > 0 && 'Here’s what’s available now.'}</p>
    )}
    {offers.length > 0 ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sortedOffers.map(offer => (
            <li id={'coupon-' + offer.id} key={offer.id} className="bz-panel overflow-hidden">
              {!brokenArt.has(offer.id) && <figure className="bg-amber-50">
                <img src={offer.art.url} alt={offer.art.alt} className="h-44 w-full object-cover" width="520" height="260" loading="lazy"
                  onError={() => markArtBroken(offer.id)} />
                <figcaption className="px-4 py-1 text-xs text-slate-600">
                  <a className="underline" href={offer.art.source}>Photo: {offer.art.credit}</a>
                  {offer.art.license ? <> · <a className="underline" href={offer.art.license}>{offer.art.licenseLabel}</a></> : offer.art.licenseLabel ? ' · ' + offer.art.licenseLabel : null}
                </figcaption>
              </figure>}
              <div className="p-4">
              <p className="mb-2 flex items-center gap-2 font-semibold text-slate-700">
                <img src={offer.art.logo} alt="" width="50" height="32" className="h-8 w-[50px] shrink-0 object-contain" onError={event => { event.currentTarget.hidden = true; }} />
                {offer.merchant}
              </p>
              <h3 className="text-xl font-bold">{offer.offer}</h3>
              <p className="mt-2 text-sm font-semibold text-slate-700">{offer.sub}</p>
              <p className="my-2 text-sm text-slate-600">{offer.terms}</p>
              <OfficialOfferQR url={offer.url} label={'Open '+offer.merchant+' official offer'}/>
              <div className="flex flex-wrap items-center gap-3">
                <a className="bz-text-link inline-flex min-h-11 items-center" href={offer.url}>View official offer</a>
                <ActivityShareButton path={'/national-deals?coupon=' + encodeURIComponent(offer.id)} title={offer.offer + ' at ' + offer.merchant} />
              </div>
              </div>
            </li>
          ))}
        </ul>
    ) : <p className="mt-4 text-slate-600">No dated restaurant offers are currently listed. Check the current merchant sources below.</p>}
    <TownSavingsFallback all />
  </PublicLayout>;
}
