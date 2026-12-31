import { normalizeUsState } from './locationMatching.ts';

type Area = { city: string; state: string };
export type TownSpecial = {
  id: string;
  merchant: string;
  title: string;
  description: string;
  priceLabel: string;
  startsAt: string;
  endsAt: string;
  expiryKind?: 'review';
  merchantEndsAt?: string;
  timezone: string;
  sourceUrl: string;
  availabilityLabel?: string;
  audience?: 'resident-only';
  campaign?: 'holiday';
  category?: 'restaurant' | 'grocery' | 'fuel' | 'retail' | 'event' | 'attraction' | 'lodging' | 'other';
  starts: number;
  ends: number;
};

export function townSpecialPath(id: string, area: Area) {
  return '/deals/local/' + encodeURIComponent(id) + '?' + new URLSearchParams({ city: area.city, state: area.state });
}

const MAX_FEATURED = 4;
const regionalKey = (area: Area) => normalizeUsState(area.state).toLowerCase() + '/' + area.city.toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const cityKey = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function sameSpecialTown(row: Area, area: Area | null) {
  return Boolean(area?.city && typeof row.city === 'string' && cityKey(row.city) === cityKey(area.city) &&
    normalizeUsState(row.state) && normalizeUsState(row.state) === normalizeUsState(area.state));
}

const timestamp = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  ? Date.parse(value) : NaN;
const label = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const hasZone = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z_+-]*(?:\/[A-Za-z0-9_+-]+)+$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true; } catch { return false; }
};
const secureUrl = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 2048 || /[\\\s]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
};

function readTownSpecials(input: unknown, area: Area | null, now: number, includeTravelOnly = false): TownSpecial[] {
  if (!input || typeof input !== 'object' || !area?.city) return [];
  const feed = input as { version?: unknown; offers?: unknown };
  if (feed.version !== 1 || !Array.isArray(feed.offers)) return [];
  const visible: TownSpecial[] = [];
  const seen = new Set<string>();
  for (const row of feed.offers) {
    if (!row || typeof row !== 'object' || row.enabled===false || (!includeTravelOnly && row.travelOnly === true) || !sameSpecialTown(row, area) ||
      typeof row.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(row.id) ||
      !label(row.title, 160) || !label(row.merchant, 160) || !label(row.description, 1200) ||
      !label(row.priceLabel, 160) || !secureUrl(row.sourceUrl) || !hasZone(row.timezone)) continue;
    const starts = timestamp(row.startsAt);
    const declaredEnd = timestamp(row.endsAt);
    const verified = timestamp(row.verifiedAt);
    const freshnessEnd = verified + 14*86400_000;
    const ends = Math.min(declaredEnd, freshnessEnd);
    const review = row.expiryKind === 'review' || freshnessEnd < declaredEnd;
    if (!(ends > now && starts < ends && verified <= now && verified < ends) || seen.has(row.id)) continue;
    seen.add(row.id);
    visible.push({
      id: row.id, title: row.title, merchant: row.merchant, description: row.description, priceLabel: row.priceLabel,
      startsAt: row.startsAt, endsAt: new Date(ends).toISOString(), expiryKind: review ? 'review' : undefined, merchantEndsAt: row.expiryKind==='review'?undefined:row.endsAt, timezone: row.timezone, sourceUrl: row.sourceUrl,
      campaign: row.campaign === 'holiday' ? 'holiday' : undefined,
      category: ['restaurant','grocery','fuel','retail','event','attraction','lodging','other'].includes(row.category) ? row.category : undefined,
      audience: row.audience === 'resident-only' ? 'resident-only' : undefined,
      availabilityLabel: label(row.availabilityLabel, 160) ? row.availabilityLabel : undefined, starts, ends,
    });
  }
  return visible;
}

export function currentTownSpecials(input: unknown, area: Area | null, now = Date.now()) {
  return readTownSpecials(input, area, now).filter(row => row.starts <= now);
}

export function findTownSpecial(input: unknown, area: Area | null, id: string, now = Date.now()) {
  return readTownSpecials(input, area, now).find(row => row.id === id);
}

export const holidaySpecialOrder = (a: TownSpecial, b: TownSpecial) =>
  Number(b.campaign === 'holiday') - Number(a.campaign === 'holiday');

export function selectTownSpecials(input: unknown, area: Area | null, now = Date.now()) {
  const result: { active: TownSpecial[]; next: TownSpecial | undefined } = { active: [], next: undefined };
  const visible = readTownSpecials(input, area, now);
  const audienceOrder = (a: TownSpecial, b: TownSpecial) => Number(a.audience === 'resident-only') - Number(b.audience === 'resident-only');
  result.active = visible.filter(row => row.starts <= now).sort((a, b) => audienceOrder(a, b) || holidaySpecialOrder(a, b) || a.ends - b.ends).slice(0, MAX_FEATURED);
  if (!result.active.length) result.next = visible.filter(row => row.starts > now).sort((a, b) => a.starts - b.starts)[0];
  return result;
}

export function specialTime(when: number, timeZone?: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short',
  }).format(when);
}

export function activeTownSpecialGroups(input: unknown, now = Date.now()) {
  const feed = input as { version?: unknown; offers?: unknown } | null | undefined;
  if (feed?.version !== 1 || !Array.isArray(feed.offers)) return [];
  const groups = new Map<string, { area: Area; offers: unknown[] }>();
  for (const row of feed.offers) {
    if (typeof row?.city !== 'string' || !row.city.trim() || typeof row.state !== 'string') continue;
    const state = normalizeUsState(row.state);
    if (!state) continue;
    const key = state + ':' + cityKey(row.city);
    const group = groups.get(key) || { area: { city: row.city, state }, offers: [] };
    group.offers.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.values()).map(({ area, offers }) => ({
    area,
    deals: selectTownSpecials({ version: 1, offers }, area, now).active.filter(deal => deal.audience !== 'resident-only'),
  })).filter(group => group.deals.length);
}

// Regional attractions are discovery suggestions, never local merchant coupons.
export function regionalAttractionSpecials(input: unknown, area: Area | null, now = Date.now()) {
  const state = normalizeUsState(area?.state);
  if (!state || !area?.city || !input || typeof input !== 'object') return [];
  const feed = input as { version?: unknown; offers?: unknown };
  if (feed.version !== 1 || !Array.isArray(feed.offers)) return [];
  const result: Array<TownSpecial & { destination: Area }> = [];
  const ids = new Set<string>();
  for (const row of feed.offers) {
    if (!row || row.category !== 'attraction' || typeof row.city !== 'string' || typeof row.state !== 'string' || sameSpecialTown(row, area)) continue;
    const destination = { city: row.city, state: normalizeUsState(row.state) };
    const statewide = row.statewideTravel === true && destination.state === state;
    if (!statewide && (!Array.isArray(row.regionalTownKeys) || !row.regionalTownKeys.includes(regionalKey(area)))) continue;
    if (!destination.state || !Array.isArray(row.regionalStates) || !row.regionalStates.some((s: unknown) => typeof s === 'string' && normalizeUsState(s) === state)) continue;
    if (row.audience === 'resident-only' && state !== destination.state) continue;
    const deal = readTownSpecials({ version: 1, offers: [row] }, destination, now, true).find(deal => deal.starts <= now);
    if (!deal || ids.has(deal.id)) continue;
    ids.add(deal.id); result.push({ ...deal, destination });
  }
  return result.sort((a,b) => a.ends - b.ends || a.merchant.localeCompare(b.merchant));
}

export function nationalTravelSpecials(input: unknown, now = Date.now()) {
  if (!input || typeof input !== 'object') return [];
  const feed = input as {version?: unknown; offers?: unknown};
  if (feed.version !== 1 || !Array.isArray(feed.offers)) return [];
  const result: Array<TownSpecial & {destination: Area}> = [];
  const seen = new Set<string>();
  for (const row of feed.offers) {
    if (!row || !['attraction','lodging'].includes(row.category) || row.nationalTravel !== true || row.audience === 'resident-only' || typeof row.city !== 'string' || !normalizeUsState(row.state)) continue;
    const destination = {city: row.city,state: normalizeUsState(row.state)};
    const deal = readTownSpecials({version:1,offers:[row]},destination,now,true).find(deal => deal.starts <= now);
    if (!deal || seen.has(deal.id)) continue;
    seen.add(deal.id); result.push({...deal,destination});
  }
  return result.sort((a,b) => a.ends-b.ends);
}
