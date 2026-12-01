export const PAYOUT_TIMEZONE = 'America/Chicago';

export function payoutCalendarDay(date: Date, timeZone = PAYOUT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(value => value.type === type)?.value || '';
  return [part('year').padStart(4, '0'), part('month'), part('day')].join('-');
}

export function getNextScheduledPayday(date = new Date(), timeZone = PAYOUT_TIMEZONE): string {
  const local = payoutCalendarDay(date, timeZone);
  const [year, month, day] = local.split('-').map(Number);
  const payday = day <= 15 ? 15 : new Date(Date.UTC(year, month, 0)).getUTCDate();
  return local.slice(0, 8) + payday;
}

export function getScheduledPaydayOnOrAfter(eligibleAt?: string | null, timeZone = PAYOUT_TIMEZONE): string {
  const date = eligibleAt ? new Date(eligibleAt) : new Date();
  return getNextScheduledPayday(Number.isNaN(date.getTime()) ? new Date() : date, timeZone);
}
