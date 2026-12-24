// Pure launch-policy calculator. No database mutation, grant, checkout or billing.
// Server integration must supply verified ownership, live inventory and monthly usage.
import { launchListingRate } from './approvedLaunchRates';
export const introductoryPromotion = {
  startAt: '2027-01-01T06:00:00.000Z',
  endAt: '2027-04-01T05:00:00.000Z',
  zone: 'America/Chicago',
  listingSlots: 25,
  placements: { daily_deal: {days:1, monthlyLimit:1}, featured_business:{days:7, monthlyLimit:1} },
} as const;

const timestamp = (raw: number) => {
  if (!Number.isFinite(raw)) throw new Error('Invalid promotion timestamp.');
  return raw;
};
const monthFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: introductoryPromotion.zone, year:'numeric', month:'2-digit'
});
export function centralCalendarMonth(ms: number) {
  const parts = monthFormatter.formatToParts(new Date(timestamp(ms)));
  return parts.find(p=>p.type==='year')!.value + '-' + parts.find(p=>p.type==='month')!.value;
}

export function introductoryPhase(now: number = Date.now()) {
  timestamp(now);
  if (now < Date.parse(introductoryPromotion.startAt)) return 'upcoming';
  if (now >= Date.parse(introductoryPromotion.endAt)) return 'ended';
  return 'open';
}

export function introductoryListingQuote(active: number, verified: boolean, now: number = Date.now()) {
  if (!Number.isSafeInteger(active) || active < 0) throw new Error('Invalid active listing count.');
  const freeCapacity = introductoryPhase(now) === 'open' && verified === true
    ? introductoryPromotion.listingSlots : launchListingRate.freeActiveSlots;
  const amountCents = active > launchListingRate.maxStandardActiveSlots ? launchListingRate.unlimitedMonthlyCents :
    active > freeCapacity ? launchListingRate.standardMonthlyCents : 0;
  return {freeCapacity, amountCents, automaticCharge:false as const};
}

type Placement = keyof typeof introductoryPromotion.placements;
type Usage = {month:string; placement:Placement; reservedOrUsed:boolean};
// Evaluate one requested placement; availability and business identity must be verified
// by the authoritative service. A reserved placement consumes the allowance to prevent duplicates.
export function introductoryPlacementQuote(input: {
  now: number; start: number; verified: boolean; optedIn: boolean; available: boolean;
  placement: Placement; usage: readonly Usage[];
}) {
  const {now,start,placement,usage} = input;
  timestamp(start);
  const offer = introductoryPromotion.placements[placement];
  if (!offer) throw new Error('Invalid placement type.');
  const month = centralCalendarMonth(now);
  const end = start + offer.days*86400000;
  const eligible = introductoryPhase(now) === 'open' && input.verified === true &&
    input.optedIn === true && input.available === true && start >= now &&
    centralCalendarMonth(start) === month &&
    end <= Date.parse(introductoryPromotion.endAt) &&
    !usage.some(u=>u.month===month && u.placement===placement && u.reservedOrUsed===true);
  return {eligible, month, end, days:offer.days, amountCents:eligible?0:null, automaticCharge:false as const};
}
