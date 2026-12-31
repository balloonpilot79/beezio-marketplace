import { currentSavings } from '../../shared/savingsCatalog';
import { mergeCampaigns } from '../../shared/corporateCampaigns';
import { corporateCouponFeed } from '../../shared/corporateCouponPolicy';
import { useEffect, useState } from 'react';
import curatedFeed from '../../public/data/local-specials.json';
import { nationalTravelSpecials } from '../utils/townSpecials';
import { DealCardVisual } from '../components/LocalDealVisual';
import { reviewedDealPhoto } from '../utils/reviewedDealPhoto';
import { Link, useSearchParams } from 'react-router-dom';
import DailyDealShareButton from '../components/DailyDealShareButton';
import TownSavingsFallback, { OfficialOfferQR } from '../components/TownSavingsFallback';
import { currentNationalCoupons } from '../components/daytonaMarket.js';
import PublicLayout from '../components/layout/PublicLayout';
import { nationalCouponArt } from '../utils/reviewedDealPhoto';

export default function NationalDealsPage() {
  const [params] = useSearchParams();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (typeof window === 'undefined') return; const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);
  const travel = nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)), now);
  const coupon = params.get('coupon');
  const [brokenArt, setBrokenArt] = useState<Set<string>>(() => new Set());
  const markArtBroken = (id: string) => setBrokenArt(previous => new Set(previous).add(id));
  const offers = currentNationalCoupons(now).flatMap(offer => {
    const art = nationalCouponArt(offer.id);
    return art ? [{ ...offer, art }] : [];
  });
  const selectedSavings=currentSavings(undefined,now,true).find(entry=>entry.id===coupon&&entry.kind!=='finder');
  const selectedTravel=travel.find(entry=>entry.id===coupon);
  const sortedOffers = offers.sort((a, b) => Number(b.id === coupon) - Number(a.id === coupon));
  return <PublicLayout>
    <nav aria-label="Deal categories" className="mb-4 flex flex-wrap gap-4">
      <Link className="bz-text-link" to="/deals">Browse Direct Deals</Link>
      <Link className="bz-text-link" to="/marketplace">Shop Beezio Marketplace</Link>
    </nav>
    <h1 id="national-coupons" className="text-3xl font-bold tracking-tight sm:text-5xl">National & Regional Savings</h1>
    <p className="mt-3 text-slate-600">Find official restaurant offers, fuel price sources, retail ads and things to do. Redeem offers with the merchant, not through Beezio. Check terms and participating locations. Photos are representative.</p>
    {selectedSavings && <section className="bz-panel p-4 my-4" aria-label="Selected deal"><h2>{selectedSavings.title}</h2><p>{selectedSavings.merchant} · Confirm participation</p><p>{selectedSavings.terms}</p><a className="bz-button bz-button-gold" href={selectedSavings.url}>Get the deal</a><DailyDealShareButton path={'/national-deals?coupon='+selectedSavings.id} title={selectedSavings.title+' at '+selectedSavings.merchant}/></section>}
    {selectedTravel && <section className="bz-panel p-4 my-4" aria-label="Selected destination deal"><h2>{selectedTravel.title}</h2><p>{selectedTravel.merchant} · {selectedTravel.destination.city}, {selectedTravel.destination.state}</p><p>{selectedTravel.description}</p><a className="bz-button bz-button-gold" href={selectedTravel.sourceUrl}>Get the deal</a><DailyDealShareButton path={'/national-deals?coupon='+selectedTravel.id} title={selectedTravel.title+' at '+selectedTravel.merchant}/></section>}
    {coupon && !selectedTravel && !selectedSavings && !offers.some(offer => offer.id === coupon) && (
      <p role="status" className="mt-4">That offer is no longer listed. {offers.length > 0 && 'Here’s what’s available now.'}</p>
    )}
    {offers.length > 0 ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sortedOffers.map(offer => (
            <li id={'coupon-' + offer.id} key={offer.id} className="bz-panel bz-deal-card bz-flyer-tile bz-offer-visual">
              <div className="bz-flyer-content">
                <p className="bz-offer-brand">{offer.merchant} · National offer</p>
                <h3>{offer.offer}</h3>
                <p className="text-xs text-slate-600">Through {new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'}).format(Date.parse(offer.until)-1)} · check your restaurant</p>
                <a className="bz-button bz-button-gold bz-flyer-redeem" href={offer.url}>Get the deal</a>
                <details className="mt-2 text-sm"><summary>Terms &amp; details</summary><p>{offer.terms}</p><OfficialOfferQR url={offer.url} label={'Open '+offer.merchant+' official offer'}/><DailyDealShareButton path={'/national-deals?coupon=' + encodeURIComponent(offer.id)} title={offer.offer + ' at ' + offer.merchant} /></details>
              </div>
              {!brokenArt.has(offer.id) && <figure className="bz-deal-photo">
                <img src={offer.art.url} alt={offer.art.alt} width="520" height="390" loading="lazy" onError={() => markArtBroken(offer.id)} />
                <figcaption><a href={offer.art.source}>Photo: {offer.art.credit}</a>{offer.art.license && <> · <a href={offer.art.license}>{offer.art.licenseLabel}</a></>}</figcaption>
              </figure>}
            </li>
          ))}
        </ul>
    ) : <p className="mt-4 text-slate-600">No dated restaurant offers are currently listed. Check the current merchant sources below.</p>}
    {travel.length > 0 && <section className="mt-10 space-y-4" aria-labelledby="travel-deals">
      <h2 id="travel-deals" className="text-2xl font-bold">Vacation, hotel &amp; attraction savings</h2>
      <p className="text-slate-600">Plan your next trip anywhere in America. These are destination offers, not coupons for your hometown.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{travel.map(deal => <article key={deal.id} className="bz-panel bz-deal-card">
        {reviewedDealPhoto({id:deal.id, offer:deal.title}) && <DealCardVisual photo={reviewedDealPhoto({id:deal.id, offer:deal.title})} label={deal.priceLabel} kind={deal.category || "attraction"} href={deal.sourceUrl} title={deal.title}/> }
        <div className="p-4"><p className="text-sm font-semibold text-slate-700">{deal.merchant} · {deal.destination.city}, {deal.destination.state}</p>
          <h3 className="text-lg font-bold">{deal.title}</h3><p className="text-sm font-medium">{deal.availabilityLabel}</p>
          <p className="my-2 text-sm text-slate-600">{deal.description}</p><a className="bz-text-link inline-flex min-h-11 items-center" href={deal.sourceUrl}>See official offer</a>
          <DailyDealShareButton path={'/national-deals?coupon='+encodeURIComponent(deal.id)} title={deal.title+' at '+deal.merchant}/></div>
      </article>)}</div>
    </section>}
    <aside className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-4" aria-label="Business promotion">
      <div><p className="font-bold text-slate-900">Want your business promoted?</p><p className="text-sm text-slate-600">Share a real deal with us and help connect America’s Main Streets.</p></div>
      <a className="bz-button bz-button-gold" href="mailto:support@beezio.co?subject=Promote%20my%20business%20on%20Beezio">Message Beezio</a>
    </aside>
    <TownSavingsFallback all />
  </PublicLayout>;
}
