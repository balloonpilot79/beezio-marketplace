/**
 * Shared policy for the free Chamber of Commerce welcome benefits.
 *
 * Not an authorization boundary: a server/database transaction must verify
 * membership, lock the claim, insert the promotion, and mark it redeemed.
 * The existing buyer/affiliate referral codes and PayPal ledger are unchanged.
 */
export const CHAMBER_WELCOME_DAYS = Object.freeze({daily_deal: 3, featured: 7});
// Each calendar month begins at midnight in Beezio’s Central time zone.
export function chamberBenefitMonth(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit'}).formatToParts(now);
  const part = (type:string) => parts.find(p=>p.type===type)?.value;
  return `${part('year')}-${part('month')}-01`;
}
export type ChamberPlacement = keyof typeof CHAMBER_WELCOME_DAYS;
export type ChamberTown = {city: string; state: string};
type Partner = {id: string; status: 'pending' | 'active' | 'paused'};
type Enrollment = {
  partnerId: string;
  ownerUserId: string;
  status: 'pending' | 'verified' | 'revoked';
  homeTown: ChamberTown;
  redeemed: Partial<Record<ChamberPlacement, boolean>>; // current month only
};
export type ChamberWelcomeRequest = {
  partner: Partner;
  enrollment: Enrollment;
  ownerUserId: string;
  placement: ChamberPlacement;
  targetTown: ChamberTown;
  startsAt: string;
  now?: number;
};
const DAY_MS = 86_400_000;

export function normalizeChamberCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  return /^CH-[A-Z0-9]{8,32}$/.test(code) ? code : null;
}

function validTown(town: ChamberTown): boolean {
  return Boolean(town.city.trim()) && /^[A-Z]{2}$/i.test(town.state.trim());
}

function sameTown(a: ChamberTown, b: ChamberTown): boolean {
  return validTown(a) && validTown(b) &&
    a.city.trim().toLowerCase() === b.city.trim().toLowerCase() &&
    a.state.trim().toUpperCase() === b.state.trim().toUpperCase();
}

export function chamberWelcomeWindow(request: ChamberWelcomeRequest): {
  startsAt: string; endsAt: string; durationDays: number; chargeCents: 0;
} {
  const {partner, enrollment, ownerUserId, placement, targetTown} = request;
  if (partner.status !== 'active' || enrollment.status !== 'verified' ||
      enrollment.partnerId !== partner.id || !ownerUserId ||
      enrollment.ownerUserId !== ownerUserId) {
    throw new Error('An active chamber and verified business membership are required.');
  }
  if (!Object.prototype.hasOwnProperty.call(CHAMBER_WELCOME_DAYS, placement)) {
    throw new Error('Unsupported chamber placement.');
  }
  if (!sameTown(enrollment.homeTown, targetTown)) {
    throw new Error('Chamber welcome placement is available in the business home town only.');
  }
  if (enrollment.redeemed[placement]) throw new Error('This chamber monthly benefit has already been used.');
  const start = Date.parse(request.startsAt);
  const now = request.now ?? Date.now();
  if (!Number.isFinite(now) || !Number.isFinite(start) || start < now) {
    throw new Error('Choose a valid future promotion start time.');
  }
  const durationDays = CHAMBER_WELCOME_DAYS[placement];
  return {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + durationDays * DAY_MS).toISOString(),
    durationDays,
    chargeCents: 0,
  };
}
