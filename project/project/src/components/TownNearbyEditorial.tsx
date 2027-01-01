import PhotoFirstTownEntry from './PhotoFirstTownEntry';
import { nationalCouponArt } from '../utils/reviewedDealPhoto';
import { Link } from 'react-router-dom';
import type { DirectoryLocation } from '../utils/directoryLocation';
import type { MarketplaceGeo } from '../utils/marketplaceNearby';
import { isOrlandoDaytonaCorridor, nearbyEditorial, rankTownRows } from '../utils/townNearby';
import { trackTownListingClick } from '../lib/townDiscoveryAnalytics';
import { townSpecialPath, type activeTownSpecialGroups } from '../utils/townSpecials';
import { currentNationalCoupons } from './daytonaMarket.js';
import ActivityShareButton from './ActivityShareButton';

export default function TownNearbyEditorial({ location, geo, now, kind, nearbyGroups = [], hideNational = false }: {
  location: DirectoryLocation; geo: MarketplaceGeo | null; now: number; hideNational?: boolean; kind: 'localDeals' | 'upcoming'; nearbyGroups?: ReturnType<typeof activeTownSpecialGroups>;
}) {
  const groups = nearbyEditorial(location, geo, now, kind);
  const isDeal = kind === 'localDeals';
  const scheduled = isDeal && (!isOrlandoDaytonaCorridor(location) || !groups.length)
    ? rankTownRows(nearbyGroups, group => group.area, location, geo)
      .filter(item => item.scope === 1 && Number.isFinite(item.proximity.distance)).slice(0, 2)
    : [];
  const showScheduled = scheduled.length > 0 &&
    (!groups.length || scheduled[0].proximity.distance < groups[0].proximity.distance);
  const national = !hideNational && isDeal && !showScheduled && !groups.length && geo ? currentNationalCoupons(now).slice(0, 2) : [];
  if (!national.length && !showScheduled && !groups.length) return null;
  const heading = national.length ? 'National offers' : isDeal ? 'Deals nearby' : 'Events nearby';
  return <section className="hm-shop" aria-label={heading}>
    <div className="hm-section-heading"><h2>{heading}</h2></div>
    <div className="grid gap-2 sm:grid-cols-2">
      {national.map(deal => {
        const art = nationalCouponArt(deal.id);
        if (!art) return <div key={deal.id} className="min-w-0 border-b border-slate-200 py-2"><a className="bz-text-link inline-flex min-h-11 items-center" href={deal.url}>{deal.merchant} · {deal.offer}</a><p className="text-sm">{deal.terms}</p></div>;
        return <PhotoFirstTownEntry key={deal.id} photos={[art.url]} fallback={null}>{(photo, onError) =>
          <article className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3">
            <img src={photo} width="480" height="240" alt={art.alt} className="aspect-video w-full rounded object-contain" loading="lazy" onError={onError} />
            <p className="flex items-center gap-2 text-sm font-semibold">{deal.merchant}</p>
            <p className="text-sm">National offer · Participating locations</p><h3 className="font-bold">{deal.offer}</h3><p className="text-sm">{deal.terms}</p>
            <p className="text-xs text-slate-600"><a className="underline" href={art.source}>Logo: {art.credit}</a>
              {art.license ? <> · <a className="underline" href={art.license}>{art.licenseLabel}</a></> : null}</p>
            <a className="bz-text-link inline-flex min-h-11 items-center" href={deal.url} target="_blank" rel="noreferrer"
              onClick={() => trackTownListingClick({ viewer: location, origin: undefined, kind: 'deal', listingId: deal.id })}>See official offer</a>
          </article>}</PhotoFirstTownEntry>;
      })}
      {showScheduled && scheduled.map(({ row, proximity }) => {
        const deal = row.deals[0];
        const path = townSpecialPath(deal.id, row.area);
        return <div key={path} className="min-w-0 border-b border-slate-200 py-2">
          <p className="text-sm font-semibold">{proximity.label}</p>
          <p className="text-sm">{deal.merchant}</p><h3 className="font-bold">{deal.title}</h3>
          <p className="text-sm">{deal.availabilityLabel}</p>
          <Link className="bz-text-link inline-flex min-h-11 items-center" to={path}
            onClick={() => trackTownListingClick({ viewer: location, origin: row.area, kind: 'deal', listingId: deal.id })}>View deal</Link>
          <ActivityShareButton compact path={path} title={deal.title} />
        </div>;
      })}
      {!showScheduled && groups.flatMap(({ row: { origin, content }, proximity }) => {
        if (!content) return [];
        const cards = isDeal
          ? content.localDeals.slice(0, 1).map(deal => ({ id: deal.id, title: deal.offer, merchant: deal.merchant, details: deal.sub, description: deal.terms, url: deal.url }))
          : content.upcoming.slice(0, 1).map(event => ({ id: event.id, title: event.title, merchant: event.place, details: event.when, description: event.desc, url: event.url }));
        return cards.map(card => {
          const path = content.path + (isDeal ? '?offer=' : '?event=') + encodeURIComponent(card.id);
          return <div key={path} className="min-w-0 border-b border-slate-200 py-2">
            <p className="text-sm font-semibold text-slate-700">{proximity.label || origin.city + ', ' + origin.state}</p>
            <p className="text-sm">{card.merchant}</p>
            <h3 className="font-bold">{card.title}</h3>
            <p className="text-sm">{card.details}</p>
            <p className="mt-1 text-sm">{card.description}</p>
            <div className="flex flex-wrap items-center gap-x-3">
              <Link className="bz-text-link inline-flex min-h-11 items-center" to={path}
                onClick={() => trackTownListingClick({ viewer: location, origin, kind: isDeal ? 'deal' : 'event', listingId: card.id })}>View {isDeal ? 'deal' : 'event'}</Link>
              <ActivityShareButton compact path={path} title={card.title} />
            </div>
          </div>;
        });
      })}
    </div>
  </section>;
}
