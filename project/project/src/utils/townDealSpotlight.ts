import type { PublicActivity } from '../../shared/publicBusinessActivity';
import type { DirectoryLocation } from './directoryLocation';

const DAY_MS = 86_400_000;
const cityKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

/** A rotation of real, active daily deals. Free/expired deals still use the ordinary deals rail. */
export function chooseDailySpotlight(
  rows: PublicActivity[], location: DirectoryLocation | null, now = Date.now(),
) {
  if (!location?.city) return undefined;
  const town = cityKey(location.city);
  const eligible = rows.filter(row => row.placement === 'daily_deal' && row.directory_spotlight_eligible === true
    && cityKey(row.city) === town && row.state.toUpperCase() === location.state.toUpperCase()
    && Date.parse(row.starts_at) <= now && Date.parse(row.ends_at) > now)
    .sort((a, b) => a.id.localeCompare(b.id));
  // UTC day keeps the same selection for everyone visiting this town.
  return eligible[Math.floor(now / DAY_MS) % eligible.length];
}
