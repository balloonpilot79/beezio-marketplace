export const businessGiveawayDeadline = '2027-02-01T06:00:00.000Z';
export const businessGiveawayMaxImage = 1024 * 1024;
export const businessGiveawayClaimOpen = (now = Date.now()) => now < Date.parse(businessGiveawayDeadline);

export function businessGiveawayFields(body: Record<string, unknown>, today: string) {
  const { amount, endDate, confirmsArtwork } = body;
  if (typeof amount !== 'string' || !/^\d{1,4}(?:\.\d{1,2})?$/.test(amount.trim())) return null;
  const cents = Math.round(Number(amount) * 100);
  if (cents < 2500) return null;
  if (typeof endDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate <= today) return null;
  const time = Date.parse(endDate);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== endDate) return null;
  if (confirmsArtwork !== true) return null;
  return { cents, endDate };
}
