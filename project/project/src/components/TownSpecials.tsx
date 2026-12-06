import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { trackSpecialOutbound } from '../lib/shoppingAnalytics';
import { selectTownSpecials, specialTime, type TownSpecial } from '../utils/townSpecials';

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

export function useTownSpecials(area: Area | null) {
  const [feed, setFeed] = useState<unknown>();
  const [now, setNow] = useState(Date.now);
  const enabled = Boolean(area?.city && area?.state);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    void getFeed().then(data => { if (mounted) setFeed(data); });
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [enabled]);
  return useMemo(() => selectTownSpecials(feed, area, now), [feed, area?.city, area?.state, now]);
}

function SpecialCard({ deal, upcoming, city, state }: { deal: TownSpecial; upcoming: boolean; city: string; state: string }) {
  const when = upcoming ? deal.starts : deal.ends;
  return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 sm:p-4">
    <p className="break-words text-sm font-semibold text-slate-600">{deal.merchant}</p>
    <p className="text-xs text-slate-600">Public offer · Redeem with the business</p>
    {deal.audience === 'resident-only' && <p className="text-xs font-bold text-amber-900">Resident eligibility required</p>}
    <h3 className="break-words font-bold">{deal.title}</h3>
    <p className="text-sm font-semibold">{deal.priceLabel}</p>
    {(upcoming || !deal.availabilityLabel) && <p className="text-sm text-slate-600">{upcoming ? 'Starts ' : 'Ends '}
      <time dateTime={upcoming ? deal.startsAt : deal.endsAt}>{specialTime(when, deal.timezone)}</time></p>}
    {deal.availabilityLabel && <p className="text-sm text-slate-600">{deal.availabilityLabel}</p>}
    <p className="mt-2 break-words text-sm">{deal.description}</p>
    <a className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline"
      href={deal.sourceUrl} target="_blank" rel="noreferrer"
      aria-label={`See official offer: ${deal.title} at ${deal.merchant}`}
      onClick={() => trackSpecialOutbound(deal.id, city, state)}>See official offer</a>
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
  const shown = isUpcoming ? (next ? [next] : []) : active;
  if (!shown.length && !native) return null;
  return <section id="town-specials" aria-labelledby="town-specials-title" className={home ? 'hm-shop' : 'space-y-3'}>
    <div className={home ? 'hm-section-heading' : 'flex flex-wrap items-baseline justify-between gap-2'}>
      <h2 id="town-specials-title" className={home ? undefined : 'text-2xl font-bold'}>
        {isUpcoming ? `Next special in ${city}` : `Today’s ${city} Specials`}
      </h2>
      {more}
    </div>
    {shown.length > 0 && <div className={`grid gap-2 sm:gap-4 ${shown.length > 1 ? 'sm:grid-cols-2' : ''}`}>
      {shown.map(deal => <SpecialCard key={deal.id} deal={deal} upcoming={isUpcoming} city={city} state={state} />)}
    </div>}
    {native && <div className={shown.length > 0 ? 'mt-3' : undefined}>
      {shown.length > 0 && <p className="mb-2 text-sm font-semibold text-slate-600">Deals posted on Beezio</p>}{native}
    </div>}
  </section>;
}
