import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { activityPath, isActivityId, type PublicActivity } from '../../shared/publicBusinessActivity';
import { readDirectoryLocation, withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import { normalizeUsState } from '../utils/locationMatching';

const anchor = 'town-weekend-events';
const clean = (value: string) => value.trim().toLocaleLowerCase('en-US');

export function townWeekendLink(city: string, state: string) {
  return '/home?' + new URLSearchParams({ city, state, view: 'weekend' }) + '#' + anchor;
}

export function requestedWeekendTown(params: URLSearchParams, area: DirectoryLocation | null) {
  const requested = params.get('view') === 'weekend' ? readDirectoryLocation(params) : null;
  return requested?.city && area?.state === requested.state && clean(area.city) === clean(requested.city)
    ? requested : null;
}

export function weekendTimeZone(town: DirectoryLocation) {
  if (town.state === 'IA') return 'America/Chicago';
  if (town.state === 'FL' && ['daytona beach', 'fort lauderdale'].includes(clean(town.city))) return 'America/New_York';
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function weekendEvents(rows: PublicActivity[], town: DirectoryLocation, now = Date.now(), zone = weekendTimeZone(town)) {
  const calendar = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' });
  const day = (timestamp: number) => {
    const parts = Object.fromEntries(calendar.formatToParts(timestamp).map(({ type, value }) => [type, value]));
    return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  };
  const today = day(now);
  const weekday = new Date(today).getUTCDay();
  const dayMs = 86400000;
  const friday = today + (weekday === 0 ? -2 : 5 - weekday) * dayMs;
  const sunday = friday + 2 * dayMs;
  const seen = new Set<string>();
  return rows.filter(row => {
    const start = Date.parse(row.starts_at);
    const end = Date.parse(row.ends_at);
    if (!isActivityId(row.id) || seen.has(row.id) || !row.title?.trim() ||
      !row.city || clean(row.city) !== clean(town.city) || normalizeUsState(row.state) !== town.state ||
      !Number.isFinite(start) || !Number.isFinite(end) || start >= end || end <= now ||
      day(start) > sunday || day(end - 1) < friday) return false;
    seen.add(row.id);
    return true;
  }).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

export default function TownWeekendEvents({ town, result }: {
  town: DirectoryLocation; result: { rows: PublicActivity[]; loading: boolean; failed: boolean };
}) {
  const timeZone = weekendTimeZone(town);
  const events = result.loading || result.failed ? [] : weekendEvents(result.rows, town, Date.now(), timeZone);
  const dates = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  useEffect(() => {
    if (window.location.hash !== '#' + anchor) return;
    const frame = window.requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: 'start' }));
    return () => window.cancelAnimationFrame(frame);
  }, [town.city, town.state]);

  return <section id={anchor} className="hm-shop scroll-mt-24" aria-labelledby={anchor + '-heading'}>
    <h2 id={anchor + '-heading'}>This weekend in {town.city}, {town.state}</h2>
    {result.loading ? <p role="status">Loading local events…</p> : result.failed ? <p>Local events couldn’t load right now.</p> :
      events.length === 0 ? <p>No events are listed for this weekend yet.</p> :
        <ul className="my-3 space-y-2">
          {events.slice(0, 5).map(event => <li key={event.id}>
            <Link className="bz-text-link" to={withDirectoryLocation(activityPath('events', event.id), town)}>{event.title}</Link>
            <span className="block text-sm">{dates.format(new Date(event.starts_at))}{event.venue ? ' · ' + event.venue : ''}</span>
          </li>)}
        </ul>}
    <Link className="bz-text-link" to={withDirectoryLocation('/events', town)}>See all upcoming events</Link>
  </section>;
}
