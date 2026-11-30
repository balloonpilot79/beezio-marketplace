export type RestaurantWindow = { startsAt: string; endsAt: string; capacity: number };

export function parseRestaurantWindow(value: any): RestaurantWindow | null {
  const start = typeof value?.startsAt === 'string' ? Date.parse(value.startsAt) : NaN;
  const end = typeof value?.endsAt === 'string' ? Date.parse(value.endsAt) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 86400000 ||
    !Number.isInteger(value.capacity) || value.capacity < 1 || value.capacity > 1000) return null;
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString(), capacity: value.capacity };
}

export function toLocalWindowInput(value: string) {
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) return '';
  return new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function formatRestaurantWindow(start: string, end: string) {
  return new Date(start).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) +
    ' to ' + new Date(end).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
