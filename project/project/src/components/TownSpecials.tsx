import CopyOfferCode from './CopyOfferCode';
import { mergeCampaigns } from '../../shared/corporateCampaigns';
import { corporateCouponFeed } from '../../shared/corporateCouponPolicy';
import { Tag } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { trackSpecialOutbound } from '../lib/shoppingAnalytics';
import { activeTownSpecialGroups, findTownSpecial, holidaySpecialOrder, selectTownSpecials, specialTime, townSpecialPath, type TownSpecial } from '../utils/townSpecials';
import { townContentPath } from '../../shared/townContentPaths';
import ActivityShareButton from './ActivityShareButton';
import DailyDealShareButton from './DailyDealShareButton';
import { townCardPhoto } from '../utils/townCardPhoto';
import { DealCardVisual } from './LocalDealVisual';
import AttractionSourceLinks from './AttractionSourceLinks';
import { isAttractionPhotoHeld } from '../utils/attractionPhotoReview';
import { reviewedDealPhoto } from '../utils/reviewedDealPhoto';

type Area = { city: string; state: string };
export type SpecialsSelection = ReturnType<typeof selectTownSpecials>;
let cachedFeed: Promise<unknown> | undefined;

function getFeed() {
  cachedFeed ??= fetch('/data/local-specials.json').then(response => {
    if (!response.ok) throw new Error('Local specials unavailable');
    return response.json() as Promise<unknown>;
  }).catch(() => {
    cachedFeed = undefined;
    return undefined;
  });
  return cachedFeed;
}

function useTownSpecialFeed(area: Area | null) {
  const [feed, setFeed] = useState<unknown>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [now, setNow] = useState(Date.now);
  const enabled = Boolean(area?.city && area?.state);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void getFeed().then(data => {
      if (!mounted) return;
      setFeed(corporateCouponFeed(mergeCampaigns(data)));
      setStatus(data === undefined ? 'failed' : 'ready');
    });
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [enabled]);
  return { feed, now, status };
}

export function useTownSpecials(area: Area | null) {
  const { feed, now } = useTownSpecialFeed(area);
  return useMemo(() => selectTownSpecials(feed, area, now), [feed, area?.city, area?.state, now]);
}

export function useTownDiscoverySpecials(area: Area) {
  const { feed, now, status } = useTownSpecialFeed(area);
  return useMemo(() => ({
    specials: selectTownSpecials(feed, area, now),
    nearbyGroups: activeTownSpecialGroups(feed, now),
    loading: status === 'loading',
  }), [feed, area.city, area.state, now, status]);
}

export function useTownSpecialDetail(area: Area | null, id: string) {
  const { feed, now, status } = useTownSpecialFeed(area);
  const deal = findTownSpecial(feed, area, id, now);
  return { deal, status, upcoming: !!deal && deal.starts > now };
}

const artwork: Record<string, string> = {
  'orlando-cold-stone-2027': 'discovery-special-ice-cream',
  'orlando-escape-ventures-2027': 'discovery-special-escape',
};

export function SpecialCard({ deal, upcoming, city, state, compact = false, photosOnly = false }: { deal: TownSpecial; upcoming: boolean; city: string; state: string; compact?: boolean; photosOnly?: boolean }) {
  const [broken, setBroken] = useState(false);
  const photo = reviewedDealPhoto({ id: deal.id, offer: deal.title, merchant:deal.merchant,category:deal.category });
  if (photosOnly && (broken || !townCardPhoto(photo?.url))) return null;
  const when = upcoming ? deal.starts : deal.ends;
  const sharePath = (!upcoming && townContentPath({city, state}, 'deals', deal.id)) || townSpecialPath(deal.id, {city, state});
  if(isAttractionPhotoHeld(deal.id)) return <AttractionSourceLinks rows={[{id:deal.id,title:deal.title,merchant:deal.merchant,sourceUrl:deal.sourceUrl,detailsPath:sharePath,terms:deal.availabilityLabel}]}/>;
  const dailySharePath = !upcoming && deal.audience!=='resident-only' && (deal.category==='attraction'||deal.category==='lodging') ? '/national-deals?coupon='+encodeURIComponent(deal.id) : sharePath;
  if (!photo && !upcoming) return <div className="min-w-0 border-b border-slate-200 py-2"><a href={deal.sourceUrl} className="bz-text-link inline-flex min-h-11 items-center">{deal.title} · {deal.merchant}</a><details><summary>Eligibility &amp; terms</summary><p>{deal.availabilityLabel} · {deal.description}</p></details><CopyOfferCode id={deal.id} url={deal.sourceUrl}/><DailyDealShareButton path={dailySharePath} title={deal.title+' at '+deal.merchant}/></div>;
  if (compact) return <article className="discovery-special">
    {photo&&<DealCardVisual photo={photo} label={deal.priceLabel} kind={deal.category} href={deal.sourceUrl} title={deal.title}/>}

    <a className="discovery-special-body" href={deal.sourceUrl}
      target="_blank" rel="noreferrer" aria-label={`See official offer: ${deal.title} at ${deal.merchant}`}
      onClick={() => trackSpecialOutbound(deal.id, city, state)}>
      <h3 className="break-words">{deal.title}</h3>
      <p className="mt-1 break-words text-sm font-semibold">{deal.merchant}</p>
      {deal.availabilityLabel && <p className="break-words text-xs">{deal.availabilityLabel}</p>}
      {deal.audience === 'resident-only' && <p className="text-xs font-bold text-amber-900">Resident eligibility required</p>}
      <p className="text-xs text-slate-700">{upcoming ? 'Starts ' : deal.expiryKind==='review'?'Recheck by ':'Ends '}
        <time dateTime={upcoming ? deal.startsAt : deal.endsAt}>{new Intl.DateTimeFormat('en-US', { timeZone: deal.timezone, month: 'short', day: 'numeric', year: 'numeric' }).format(upcoming ? when : when - 1)}</time>
      </p>
      <span className="mt-1 inline-block text-xs font-semibold underline">See official offer</span>
    </a>
    <div className="discovery-special-share">{!upcoming?<DailyDealShareButton path={dailySharePath} title={deal.title+' at '+deal.merchant} ariaLabel={'Share '+deal.title}/>:<ActivityShareButton compact path={sharePath} title={deal.title} />}</div>
  </article>;
  return <article className={`bz-deal-card bz-mobile-compact ${deal.category==='attraction'||deal.category==='lodging'?'bz-travel-card':'bz-flyer-tile'} min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900`} onErrorCapture={photosOnly ? () => setBroken(true) : undefined}>
    {photo || deal.category!=='attraction' ? <DealCardVisual photo={photo} label={deal.priceLabel} kind={deal.category} href={deal.sourceUrl} title={deal.title} /> : null}
    <div className="p-3 sm:p-4 bz-mobile-copy">
    <h3 className="break-words font-bold">{deal.title}</h3>
    <p className="break-words text-sm font-semibold text-slate-600">{deal.merchant}</p>
    <p className="text-xs text-slate-600">Public offer · Redeem with the business</p>
    {deal.audience === 'resident-only' && <p className="text-xs font-bold text-amber-900">Resident eligibility required</p>}
    <p className="text-sm font-semibold">{deal.priceLabel}</p>
    <p className="text-sm text-slate-600">{upcoming ? 'Starts ' : deal.expiryKind==='review'?'Recheck by ':'Ends '}
      <time dateTime={upcoming ? deal.startsAt : deal.endsAt}>{specialTime(when, deal.timezone)}</time></p>
    {deal.expiryKind==='review'&&deal.merchantEndsAt&&<p className="text-sm text-slate-600">Merchant offer ends {specialTime(Date.parse(deal.merchantEndsAt)-1,deal.timezone)}</p>}
    {deal.availabilityLabel && <p className="text-sm text-slate-600">{deal.availabilityLabel}</p>}
    <p className="mt-2 break-words text-sm bz-desktop-terms">{deal.description}</p><details className="bz-phone-terms"><summary>Eligibility &amp; terms</summary><p>{deal.description}</p></details>
    <CopyOfferCode id={deal.id} url={deal.sourceUrl}/><div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-2">
    <a className="bz-button bz-button-gold bz-flyer-redeem inline-flex min-h-11 items-center text-sm font-semibold"
      href={deal.sourceUrl} target="_blank" rel="noreferrer"
      aria-label={`See official offer: ${deal.title} at ${deal.merchant}`}
      onClick={() => trackSpecialOutbound(deal.id, city, state)}>Get the deal</a>
      {!upcoming?<DailyDealShareButton path={dailySharePath} title={deal.title+' at '+deal.merchant} ariaLabel={'Share '+deal.title}/>:<ActivityShareButton path={sharePath} title={deal.title} />}
    </div>
    </div>
  </article>;
}

export function TownSpecials({ city, state, specials, native, more, home = false }: {
  city: string;
  state: string;
  specials: SpecialsSelection;
  native?: ReactNode;
  more?: ReactNode;
  home?: boolean;
}) {
  const { active, next } = specials;
  const isUpcoming = !active.length && !native;
  const shown = isUpcoming ? (next ? [next] : []) : home
    ? [...active].sort((a, b) => holidaySpecialOrder(a, b) || Number(Boolean(artwork[b.id])) - Number(Boolean(artwork[a.id]))).slice(0, native ? 1 : 2)
    : active;
  if (!shown.length && !native) return null;
  return <section id="town-specials" aria-labelledby="town-specials-title" className={home ? 'hm-shop' : 'space-y-3'}>
    <div className={home ? 'hm-section-heading' : 'flex flex-wrap items-baseline justify-between gap-2'}>
      <h2 id="town-specials-title" className={home ? undefined : 'text-2xl font-bold'}>
        {home ? 'Local Deals & Specials' : isUpcoming ? `Next special in ${city}` : `Today’s ${city} Specials`}
      </h2>
      {more}
    </div>
    {shown.length > 0 && <div className={`grid gap-2 sm:gap-4 ${shown.length > 1 ? 'sm:grid-cols-2' : ''}`}>
      {shown.filter(deal=>!isAttractionPhotoHeld(deal.id)).map(deal => <SpecialCard key={deal.id} deal={deal} upcoming={isUpcoming} city={city} state={state} compact={home} />)}
    </div>}
    <AttractionSourceLinks rows={shown.filter(deal=>isAttractionPhotoHeld(deal.id)).map(deal=>({id:deal.id,title:deal.title,merchant:deal.merchant,sourceUrl:deal.sourceUrl,terms:deal.availabilityLabel}))}/>
    {native && <div className={shown.length > 0 ? 'mt-3' : undefined}>
      {shown.length > 0 && <p className="mb-2 text-sm font-semibold text-slate-600">Deals posted on Beezio</p>}{native}
    </div>}
  </section>;
}
