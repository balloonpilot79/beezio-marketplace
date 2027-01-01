import CopyOfferCode from '../components/CopyOfferCode';
import TownSavingsFallback from '../components/TownSavingsFallback';
import { useEffect, useState } from 'react';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { couponPlacement } from '../../shared/couponPlacement';
import { townDirectDeals } from '../../shared/townDirectDeals';
import PublicLayout from '../components/layout/PublicLayout';
import { DealCardVisual } from '../components/LocalDealVisual';
import DailyDealShareButton from '../components/DailyDealShareButton';
import { SpecialCard } from '../components/TownSpecials';
import { readTownDirectorySnapshot } from '../utils/openStreetMapDirectory';
import { couponMerchantKey, couponMerchantOptions } from '../utils/couponMerchants';
import AttractionSourceLinks from '../components/AttractionSourceLinks';
import { isAttractionPhotoHeld } from '../utils/attractionPhotoReview';
import { filterDestinations, regionalDestinationList, travelRegion } from '../utils/travelRegions';

export default function TownDirectDealsPage() {
  const { state, city, id } = useParams();
  const [params, setParams] = useSearchParams();
  const [now, setNow] = useState(Date.now);
  const [destinationQuery,setDestinationQuery]=useState('');
  const market = state && city && /^[a-z]{2}$/i.test(state) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(city) ? city+'-'+state.toLowerCase() : '';
  const [presence,setPresence]=useState<{market:string;brands?:string[]}>();
  useEffect(()=>{
    if(!market || id || !import.meta.env.VITE_SUPABASE_URL)return;
    const abort=new AbortController();
    void readTownDirectorySnapshot(import.meta.env.VITE_SUPABASE_URL, market, abort.signal)
      .then(snapshot=>{if(!abort.signal.aborted)setPresence({market,brands:snapshot?.savingsBrands});})
      .catch(()=>{});
    return ()=>abort.abort();
  },[market,id]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const page = townDirectDeals(state, city, now);
  if (!page) return <PublicLayout><h1>Town not found</h1><Link to="/deals">Browse Beezio deals</Link></PublicLayout>;
  const { area } = page;
  const travelScope=params.get('travel')==='nationwide'?'nationwide':params.get('travel')==='statewide'?'statewide':'regional';
  const regionalTravel=regionalDestinationList(page.regionalAttractions||[],page.nationalAttractions||[],area.state);
  const travelDeals=filterDestinations(travelScope==='nationwide'?page.nationalAttractions||[]:travelScope==='statewide'?page.regionalAttractions||[]:regionalTravel,'',destinationQuery);
  const setTravelScope=(scope:string)=>{const next=new URLSearchParams(params);if(scope==='regional')next.delete('travel');else next.set('travel',scope);setParams(next,{replace:true});};
  const merchant = couponMerchantKey(params.get('merchant') || '');
  const merchantOptions = couponMerchantOptions(page.deals);
  const deals = id ? page.deals.filter(deal => deal.id === id) : merchant ? page.deals.filter(deal => couponMerchantKey(deal.merchant) === merchant) : page.deals;
  const merchantLabel = merchantOptions.find(option => option.key === merchant)?.label;
  const chooseMerchant = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('merchant', value); else next.delete('merchant');
    setParams(next, { replace: true });
  };
  const carry = params.size ? '?' + params : '';
  // Keep existing query semantics for links that explicitly ask for an in-app filter.
  const browse = new URLSearchParams(params);
  browse.set('city', area.city);
  browse.set('state', area.state);
  return <PublicLayout>
    <nav className="mb-4 flex flex-wrap gap-4" aria-label="Local shopping">
      <Link className="bz-text-link" to={page.townPath + (params.size ? '?' + params : '')}>{area.city} directory</Link>
      <Link className="bz-text-link" to={id ? page.path + carry : '/deals?' + browse}>Browse more deals</Link>
      <Link className="bz-text-link" to="/national-deals">National coupons</Link>
      {!id && !merchant && <a className="bz-text-link" href="#things-to-do">Explore {travelRegion(area.state)||'regional'} attractions &amp; travel</a>}
      <Link className="bz-text-link" to="/sell">Post a deal</Link>
    </nav>
    <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{id ? deals[0]?.offer || 'Offer no longer listed' : `Direct Deals in ${area.city}, ${area.state}`}</h1>
    {id && <Link onClick={()=>trackVisitorAction('town_cta_click',{action_kind:'explore',item_kind:'deal'})} className="bz-button bz-button-gold mt-4 inline-flex" to={page.townPath + carry}>Explore {area.city} on Beezio</Link>}
    <p className="mt-3 text-slate-600">Find current savings for this town. Redeem these public offers directly with the business, not in Beezio checkout. Check the offer’s terms before visiting.</p>
    {!id && merchantOptions.length > 0 && <details className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3" aria-label="Find coupons by merchant" open={merchant ? true : undefined}><summary className="cursor-pointer font-semibold">Filter by business</summary>
      <label className="block text-sm font-bold text-slate-800" htmlFor="coupon-merchant">Choose a business</label>
      <select id="coupon-merchant" value={merchant} onChange={event => chooseMerchant(event.currentTarget.value)} className="mt-2 min-h-11 w-full rounded-lg border border-amber-300 bg-white p-2 text-slate-900 sm:max-w-sm">
        <option value="">All businesses ({page.deals.length})</option>
        {merchant && !merchantLabel && <option value={merchant}>Selected business (no current offers)</option>}
        {merchantOptions.map(option => <option key={option.key} value={option.key}>{option.label} ({option.count})</option>)}
      </select>
      <p className="mt-2 text-sm text-slate-600" role="status">{deals.length} current {deals.length === 1 ? 'offer' : 'offers'}{merchantLabel ? ` for ${merchantLabel}` : ''} in {area.city}</p>
    </details>}
    {deals.length ? (id ? [{key:'detail',title:'',rows:deals}] : [
      {key:'daily',title:'Daily Deals',rows:deals.filter(d=>couponPlacement(d.kind)==='daily')},
      {key:'attractions',title:'Attractions',rows:deals.filter(d=>couponPlacement(d.kind)==='attractions')},
      {key:'lodging',title:'Lodging',rows:deals.filter(d=>couponPlacement(d.kind)==='lodging')},
    ]).filter(group=>group.rows.length).map(group=><section key={group.key} className="mt-6" data-coupon-placement={group.key}>
      {!id && <h2 className="mb-3 text-2xl font-bold">{group.title}</h2>}
      <ul className={'grid gap-4 ' + (id ? 'max-w-2xl' : 'sm:grid-cols-2')}>
      {group.rows.filter(deal=>id || deal.photo || (group.key==='attractions'&&!isAttractionPhotoHeld(deal.id))).map(deal => <li key={deal.id} id={'offer-' + deal.id} className="min-w-0">
        <article className={'bz-panel bz-deal-card ' + (id ? 'bz-flyer-detail' : 'bz-flyer-tile bz-offer-visual bz-mobile-compact')}>
          {id && (deal.photo||couponPlacement(deal.kind)!=='attractions') && <DealCardVisual photo={deal.photo ?? null} href={deal.url} title={deal.offer} label={deal.art || 'Local offer'} kind={deal.kind} />}
          <div className="bz-flyer-content">
            <p className="bz-offer-brand">{deal.merchant}</p>
            {!id && <h2 className="break-words text-lg font-bold"><Link className="bz-text-link" to={deal.sharePath + carry}>{deal.offer}</Link></h2>}
            {id && deal.art && <p className="font-semibold">{deal.art}</p>}
            {deal.sub && <p className="mt-1 text-sm">{deal.sub}</p>}
            {id ? <p className="my-2 break-words text-sm text-slate-600">{deal.terms}</p> : <><p className="bz-flyer-summary bz-desktop-terms">{deal.terms}</p><details className="bz-phone-terms"><summary>Eligibility &amp; terms</summary><p>{deal.terms}</p></details></>}
            <CopyOfferCode id={deal.id} url={deal.url}/>
            <div className="flex flex-wrap items-center gap-3">
              <a onClick={()=>trackVisitorAction('local_offer_click',{action_kind:'official_offer',item_kind:'deal'})} className="bz-button bz-button-gold bz-flyer-redeem" href={deal.url} target="_blank" rel="noreferrer">Get the deal</a>
              {!id && <Link className="bz-text-link" to={deal.sharePath + carry}>Terms &amp; details</Link>}
              {deal.sharePath && <DailyDealShareButton path={deal.sharePath} title={deal.offer+' at '+deal.merchant} />}
            </div>
            {deal.affiliate && <p className="mt-2 text-xs text-slate-600">Beezio may earn a commission if you book through this link. <a className="bz-text-link" href={deal.affiliate.url} target="_blank" rel="sponsored noopener noreferrer">Compare booking options</a></p>}
          </div>
          {!id && (deal.photo||couponPlacement(deal.kind)!=='attractions') && <DealCardVisual photo={deal.photo ?? null} href={deal.url} title={deal.offer} label={deal.art || 'Local offer'} kind={deal.kind} />}
        </article>
      </li>)}
    </ul>{!id && group.key==='attractions' && <AttractionSourceLinks rows={group.rows.filter(deal=>isAttractionPhotoHeld(deal.id)).map(deal=>({id:deal.id,title:deal.offer,merchant:deal.merchant,sourceUrl:deal.url,detailsPath:deal.sharePath+carry,terms:deal.sub}))}/>}
    {!id && group.key!=='attractions'  && group.rows.some(deal=>!deal.photo) && <details className="bz-source-list mt-4"><summary>More verified offers ({group.rows.filter(deal=>!deal.photo).length})</summary><ul>{group.rows.filter(deal=>!deal.photo).map(deal=><li key={deal.id}><Link to={deal.sharePath+carry}>{deal.offer} · {deal.merchant}</Link>{deal.sub && <small>{deal.sub}</small>}<details><summary>Eligibility &amp; terms</summary><p>{deal.terms}</p><CopyOfferCode id={deal.id} url={deal.url} showMerchantLink={false}/></details><div className="flex flex-wrap gap-3"><a className="bz-text-link" href={deal.url}>Official offer</a>{deal.sharePath&&<DailyDealShareButton path={deal.sharePath} title={deal.offer+' at '+deal.merchant}/>}</div></li>)}</ul></details>}</section>) : <p className="mt-6">{id ? "This deal isn’t currently listed. See the latest local deals above." : merchant ? "No verified current coupons for this business in this town." : "No verified local deals at the moment. See current national and regional savings below."}</p>}
    {!id && !merchant && <TownSavingsFallback area={area} localCount={deals.length} brands={presence?.market===market?presence.brands:undefined}/> }
    {!id && !merchant && <section id="things-to-do" className="mt-6 space-y-3" aria-labelledby="regional-attractions-heading">
      <h2 id="regional-attractions-heading" className="text-2xl font-bold">Things to Do · Attraction savings</h2>
      <p className="text-slate-600">Find things to do across your region, nearby states and anywhere in America. These are travel offers, not claims that each attraction is located in {area.city}.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">Destination coverage<select aria-label="Destination coverage" className="block w-full min-h-11 rounded-lg border p-2 font-normal" value={travelScope} onChange={event=>setTravelScope(event.currentTarget.value)}><option value="regional">{travelRegion(area.state)||'Regional'} &amp; nearby destinations</option><option value="statewide">Nearby &amp; statewide</option><option value="nationwide">Nationwide</option></select></label>
        <label className="text-sm font-bold">Search destinations<input className="block w-full min-h-11 rounded-lg border p-2 font-normal" value={destinationQuery} onChange={event=>setDestinationQuery(event.currentTarget.value)} placeholder="City, state or attraction"/></label>
      </div>
      {travelDeals.length?<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{travelDeals.filter(deal=>!isAttractionPhotoHeld(deal.id)).map(deal => <div key={deal.id}>
        <p className="mb-2 text-sm font-bold text-slate-700">Destination: {deal.destination.city}, {deal.destination.state}{deal.audience === 'resident-only' ? ' · Resident eligibility required' : ''}</p>
        <SpecialCard deal={deal} city={deal.destination.city} state={deal.destination.state} upcoming={false}/>
      </div>)}</div>:<p className="text-slate-600">No current attraction offers for this selection. Try nationwide or another destination.</p>}
      <AttractionSourceLinks rows={travelDeals.filter(deal=>isAttractionPhotoHeld(deal.id)).map(deal=>({id:deal.id,title:deal.title,merchant:deal.merchant,sourceUrl:deal.sourceUrl,place:deal.destination.city+', '+deal.destination.state,terms:deal.availabilityLabel}))}/>
    </section>}
    {!id && <aside className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-4" aria-label="Business promotion">
      <div><p className="font-bold text-slate-900">Want your business promoted?</p><p className="text-sm text-slate-600">Tell us about a real special for {area.city}. We’re connecting America’s Main Streets.</p></div>
      <a className="bz-button bz-button-gold" href={'mailto:support@beezio.co?subject=' + encodeURIComponent('Promote my business in ' + area.city + ', ' + area.state)}>Message Beezio</a>
    </aside>}
  </PublicLayout>;
}
