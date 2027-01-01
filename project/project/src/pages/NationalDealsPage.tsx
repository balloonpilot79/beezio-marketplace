import { currentSavings } from '../../shared/savingsCatalog';
import { mergeCampaigns } from '../../shared/corporateCampaigns';
import { corporateCouponFeed } from '../../shared/corporateCouponPolicy';
import { useEffect, useState } from 'react';
import curatedFeed from '../../public/data/local-specials.json';
import { nationalTravelSpecials } from '../utils/townSpecials';
import { DealCardVisual } from '../components/LocalDealVisual';
import DealImageCredit from '../components/DealImageCredit';
import { reviewedDealPhoto } from '../utils/reviewedDealPhoto';
import { Link, useSearchParams } from 'react-router-dom';
import DailyDealShareButton from '../components/DailyDealShareButton';
import CopyOfferCode from '../components/CopyOfferCode';
import TownSavingsFallback, { OfficialOfferQR } from '../components/TownSavingsFallback';
import { currentNationalCoupons } from '../components/daytonaMarket.js';
import PublicLayout from '../components/layout/PublicLayout';
import { nationalCouponArt } from '../utils/reviewedDealPhoto';
import { filterDestinations, travelRegion, travelRegions } from '../utils/travelRegions';
import AttractionSourceLinks from '../components/AttractionSourceLinks';
import { isAttractionPhotoHeld } from '../utils/attractionPhotoReview';
import { stateLabel } from '../../shared/usStateNames';

export default function NationalDealsPage() {
  const [params] = useSearchParams();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (typeof window === 'undefined') return; const timer = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(timer); }, []);
  const travel = nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)), now);
  const coupon = params.get('coupon');
  const [destinationRegion,setDestinationRegion]=useState('');
  const [destinationQuery,setDestinationQuery]=useState('');
  const destinationResults=filterDestinations(travel,destinationRegion,destinationQuery);
  const regionGroups=(Object.keys(travelRegions) as Array<keyof typeof travelRegions>).map(region=>({region,offers:destinationResults.filter(deal=>travelRegion(deal.destination.state)===region)})).filter(group=>group.offers.length); 
  const [brokenArt, setBrokenArt] = useState<Set<string>>(() => new Set());
  const markArtBroken = (id: string) => setBrokenArt(previous => new Set(previous).add(id));
  const legacyOffers=currentNationalCoupons(now);
  const offers = legacyOffers.flatMap(offer => {
    const art = nationalCouponArt(offer.id);
    return art&&!brokenArt.has(offer.id) ? [{ ...offer, art }] : [];
  });
  const selectedSavings=currentSavings(undefined,now,true).find(entry=>entry.id===coupon&&entry.kind!=='finder');
  const selectedTravel=travel.find(entry=>entry.id===coupon);
  const secondaryLegacy=legacyOffers.filter(offer=>!nationalCouponArt(offer.id)||brokenArt.has(offer.id));
  const selectedLegacy=secondaryLegacy.find(offer=>offer.id===coupon);
  const sortedOffers = offers.sort((a, b) => Number(b.id === coupon) - Number(a.id === coupon));
  return <PublicLayout>
    <nav aria-label="Deal categories" className="mb-4 flex flex-wrap gap-4">
      <Link className="bz-text-link" to="/deals">Browse Direct Deals</Link>
      <Link className="bz-text-link" to="/marketplace">Shop Beezio Marketplace</Link>
      <a className="bz-text-link" href="#travel-deals">Explore regional attractions &amp; travel</a>
    </nav>
    <h1 id="national-coupons" className="text-3xl font-bold tracking-tight sm:text-5xl">National & Regional Savings</h1>
    <p className="mt-3 text-slate-600">Find official restaurant offers, fuel price sources, retail ads and things to do. Redeem offers with the merchant, not through Beezio. Check terms and participating locations. Photos are representative.</p>
    {selectedSavings && <section className="bz-panel p-4 my-4" aria-label="Selected deal"><h2>{selectedSavings.title}</h2><p>{selectedSavings.merchant} · Confirm participation</p><p>{selectedSavings.terms}</p><a className="bz-button bz-button-gold" href={selectedSavings.url}>Get the deal</a><DailyDealShareButton path={'/national-deals?coupon='+selectedSavings.id} title={selectedSavings.title+' at '+selectedSavings.merchant}/></section>}
    {selectedTravel && <section className="bz-panel bz-deal-card my-4" aria-label="Selected destination deal"><DealCardVisual photo={reviewedDealPhoto({id:selectedTravel.id,offer:selectedTravel.title})} label={selectedTravel.priceLabel} kind={selectedTravel.category} href={selectedTravel.sourceUrl} title={selectedTravel.title}/><div className="p-4"><h2>{selectedTravel.title}</h2><p>{selectedTravel.merchant} · {selectedTravel.destination.city}, {selectedTravel.destination.state}</p><p>{selectedTravel.description}</p><a className="bz-button bz-button-gold" href={selectedTravel.sourceUrl}>Get the deal</a><DailyDealShareButton path={'/national-deals?coupon='+selectedTravel.id} title={selectedTravel.title+' at '+selectedTravel.merchant}/></div></section>}
    {selectedLegacy && !selectedSavings && <section className="bz-panel p-4 my-4" aria-label="Selected official restaurant offer"><h2>{selectedLegacy.offer}</h2><p>{selectedLegacy.merchant} · Confirm participation</p><p>{selectedLegacy.terms}</p><CopyOfferCode id={selectedLegacy.id} url={selectedLegacy.url} showMerchantLink={false}/><a className="bz-button bz-button-gold" href={selectedLegacy.url}>Get the deal</a><DailyDealShareButton path={'/national-deals?coupon='+encodeURIComponent(selectedLegacy.id)} title={selectedLegacy.offer+' at '+selectedLegacy.merchant}/></section>}
    {coupon && !selectedTravel && !selectedSavings && !selectedLegacy && !offers.some(offer => offer.id === coupon) && (
      <p role="status" className="mt-4">That offer is no longer listed. {offers.length > 0 && 'Here’s what’s available now.'}</p>
    )}
    {offers.length > 0 ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sortedOffers.map(offer => (
            <li id={'coupon-' + offer.id} key={offer.id} className="bz-panel bz-deal-card bz-flyer-tile bz-offer-visual bz-mobile-compact">
              <div className="bz-flyer-content">
                <p className="bz-offer-brand">{offer.merchant} · National offer</p>
                <h3>{offer.offer}</h3>
                <p className="text-xs text-slate-600">Through {new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'}).format(Date.parse(offer.until)-1)} · check your restaurant</p>
                <a className="bz-button bz-button-gold bz-flyer-redeem" href={offer.url}>Get the deal</a><DailyDealShareButton path={'/national-deals?coupon=' + encodeURIComponent(offer.id)} title={offer.offer + ' at ' + offer.merchant}/>
                <details className="mt-2 text-sm"><summary>Terms &amp; details</summary><p>{offer.terms}</p><OfficialOfferQR url={offer.url} label={'Open '+offer.merchant+' official offer'}/></details>
              </div>
              {!brokenArt.has(offer.id) && <figure className="bz-deal-photo">
                <img src={offer.art.url} alt={offer.art.alt} width="520" height="390" loading="lazy" onError={() => markArtBroken(offer.id)} />
                <DealImageCredit source={offer.art.source} credit={offer.art.credit} license={offer.art.license} licenseLabel={offer.art.licenseLabel} kind={/logo|wordmark/i.test(offer.art.alt)?'Logo':'Photo'}/>
              </figure>}
            </li>
          ))}
        </ul>
    ) : !secondaryLegacy.length && <p className="mt-4 text-slate-600">No dated restaurant offers are currently listed. Check the current merchant sources below.</p>}
    {secondaryLegacy.length>0 && <details className="bz-source-list mt-4" data-official-restaurant-source-list><summary>More official restaurant offers ({secondaryLegacy.length})</summary><p className="text-sm text-slate-600">Current merchant offers without approved imagery.</p><ul>{secondaryLegacy.map(offer=><li key={offer.id} data-official-restaurant-source={offer.id}><Link to={'/national-deals?coupon='+encodeURIComponent(offer.id)}>{offer.offer} · {offer.merchant}</Link><small>Through {new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'}).format(Date.parse(offer.until)-1)} · check your restaurant</small><details><summary>Eligibility &amp; terms</summary><p>{offer.terms}</p><CopyOfferCode id={offer.id} url={offer.url} showMerchantLink={false}/><OfficialOfferQR url={offer.url} label={'Open '+offer.merchant+' official offer'}/></details><div className="flex flex-wrap gap-3"><a className="bz-text-link" href={offer.url}>Official offer</a><DailyDealShareButton path={'/national-deals?coupon='+encodeURIComponent(offer.id)} title={offer.offer+' at '+offer.merchant}/></div></li>)}</ul></details>}
    {travel.length > 0 && <section className="mt-10 space-y-4" aria-labelledby="travel-deals">
      <h2 id="travel-deals" className="text-2xl font-bold">Vacation, hotel &amp; attraction savings</h2>
      <p className="text-slate-600">Explore whole regions or search for a destination anywhere in the country. Actual destinations are always shown; these are not coupons for your hometown.</p>
      <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-amber-200 bg-white p-4">
        <label className="text-sm font-bold">Explore by region<select aria-label="Explore by region" value={destinationRegion} onChange={e=>setDestinationRegion(e.currentTarget.value)} className="block w-full min-h-11 rounded-lg border p-2 font-normal"><option value="">All U.S. regions</option>{Object.keys(travelRegions).map(region=><option key={region} value={region}>{region} ({travel.filter(deal=>travelRegion(deal.destination.state)===region).length})</option>)}</select></label>
        <label className="text-sm font-bold">Search destinations<input value={destinationQuery} onChange={e=>setDestinationQuery(e.currentTarget.value)} placeholder="City, state or attraction" className="block w-full min-h-11 rounded-lg border p-2 font-normal"/></label>
      </div>
      {regionGroups.length ? regionGroups.map(group=><div key={group.region} className="space-y-3" aria-label={group.region+' destinations'}><h3 className="text-xl font-bold">{group.region} <span className="text-sm font-normal text-slate-600">· {group.offers.length} current {group.offers.length===1?'offer':'offers'}</span></h3>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{group.offers.filter(deal=>!isAttractionPhotoHeld(deal.id)).map(deal => <article key={deal.id} className="bz-panel bz-deal-card bz-mobile-compact" data-destination-offer={deal.id}>
        <DealCardVisual photo={reviewedDealPhoto({id:deal.id, offer:deal.title})} label={deal.priceLabel} kind={deal.category || "attraction"} href={deal.sourceUrl} title={deal.title}/>
        <div className="p-4 bz-mobile-copy"><p className="text-sm font-semibold text-slate-700">{deal.merchant} · {deal.destination.city}, {stateLabel(deal.destination.state)}</p>
          <h4 className="text-lg font-bold">{deal.title}</h4><p className="text-sm font-medium">{deal.availabilityLabel}</p>
          <p className="my-2 text-sm text-slate-600 bz-desktop-terms">{deal.description}</p><details className="bz-phone-terms"><summary>Eligibility &amp; terms</summary><p>{deal.description}</p></details><div className="flex flex-wrap items-center gap-3"><a className="bz-button bz-button-gold inline-flex min-h-11 items-center" href={deal.sourceUrl}>Get the deal</a>
          <DailyDealShareButton path={'/national-deals?coupon='+encodeURIComponent(deal.id)} title={deal.title+' at '+deal.merchant}/></div></div>
      </article>)}</div><AttractionSourceLinks rows={group.offers.filter(deal=>isAttractionPhotoHeld(deal.id)).map(deal=>({id:deal.id,title:deal.title,merchant:deal.merchant,sourceUrl:deal.sourceUrl,place:deal.destination.city+', '+stateLabel(deal.destination.state),detailsPath:'/national-deals?coupon='+encodeURIComponent(deal.id),terms:deal.availabilityLabel}))}/></div>) : <p role="status">No current destination deals match that selection. Try another region or search.</p>}
    </section>}
    <aside className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-4" aria-label="Business promotion">
      <div><p className="font-bold text-slate-900">Want your business promoted?</p><p className="text-sm text-slate-600">Share a real deal with us and help connect America’s Main Streets.</p></div>
      <a className="bz-button bz-button-gold" href="mailto:support@beezio.co?subject=Promote%20my%20business%20on%20Beezio">Message Beezio</a>
    </aside>
    <TownSavingsFallback all />
  </PublicLayout>;
}
