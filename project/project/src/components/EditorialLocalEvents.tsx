import ActivityShareButton from './ActivityShareButton';
import { Link } from 'react-router-dom';
import reviewed from '../data/editorial-local-events.json';
import type { PublicActivity } from '../../shared/publicBusinessActivity';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

const sourceByMarket = new Map([
  ['daytona beach|FL', { host: 'www.daytonabeach.gov', zone: 'America/New_York', label: 'City of Daytona Beach' }],
]);

const from = (city: string, state: string) => [city.trim().toLowerCase(), state.trim().toUpperCase()].join('|');
const titleKey = (title: string) => title.toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu, '');
type EditorialEvent = { id: string; city: string; state: string; title: string; venue: string;
  startsAt: string; endsAt: string; timezone: string; sourceUrl: string; sourceLabel: string;
  publicationBasis: 'owner-opt-in' | 'documented-reuse' };
type EditorialFeed = { version: number; events: EditorialEvent[] };
const data: EditorialFeed = reviewed;
const officialCalendars = new Map([['daytona beach|FL', 'https://www.daytonabeach.gov/Calendar.aspx']]);
const offsetDate = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/;

export function selectEditorialEvents(
  location: DirectoryLocation | null,
  businessEvents: PublicActivity[],
  now = Date.now(),
  feed: EditorialFeed = data,
) {
  if (!location?.city || feed.version !== 1) return [];
  const market = from(location.city, location.state);
  const source = sourceByMarket.get(market);
  if (!source) return [];
  const rows: EditorialEvent[] = [];
  const seen = new Set<string>();
  for (const row of [...feed.events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    if (from(row.city, row.state) !== market || row.timezone !== source.zone || row.sourceLabel !== source.label ||
        !['owner-opt-in', 'documented-reuse'].includes(row.publicationBasis) || !row.title || !row.venue || !offsetDate.test(row.startsAt) || !offsetDate.test(row.endsAt)) continue;
    const start = Date.parse(row.startsAt);
    const end = Date.parse(row.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= now || start > now + 45 * 86400000) continue;
    let url: URL;
    try {
      url = new URL(row.sourceUrl);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || url.host !== source.host || url.username || url.password) continue;
    const similar = businessEvents.some(event => event.city && event.state && event.starts_at &&
      from(event.city, event.state) === market && titleKey(event.title) === titleKey(row.title) &&
      Math.abs(Date.parse(event.starts_at) - start) < 60 * 60000);
    const key = titleKey(row.title) + '|' + row.startsAt;
    if (!similar && !seen.has(key)) {
      seen.add(key);
      rows.push(row);
    }
  }
  return rows;
}

export default function EditorialLocalEvents({location, businessEvents, home = false}: {
  location: DirectoryLocation | null; businessEvents: PublicActivity[]; home?: boolean;
}) {
  const list = selectEditorialEvents(location, businessEvents);
  if (!location) return null;
  const calendar = officialCalendars.get(from(location.city, location.state));
  if (!list.length) return calendar ? <p className="my-3 text-sm">
    <a className="bz-text-link" href={calendar} target="_blank" rel="noopener noreferrer">See {location.city}’s official city calendar</a>
  </p> : null;
  return <section className="hm-shop hm-events-section mb-8" aria-labelledby="editorial-local-events">
    <div className="hm-section-heading">
      <h2 id="editorial-local-events">From the local calendar</h2>
      {home && <Link className="hm-all-link" to={withDirectoryLocation('/events?category=community', location)}>More events</Link>}
    </div>
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {list.slice(0, home ? 3 : 30).map(row => <li key={row.id}><EditorialEventCard row={row} location={location} /></li>)}
    </ul>
  </section>;
}

export function EditorialEventCard({ row, location }: { row: EditorialEvent; location: DirectoryLocation }) {
  const path = withDirectoryLocation('/events/local/' + encodeURIComponent(row.id), location);
  return <article className="h-full rounded-xl border bg-white p-3">
    <h3 className="font-semibold"><Link to={path}>{row.title}</Link></h3>
    <p className="text-sm">{row.venue}</p>
    <p className="text-sm"><time dateTime={row.startsAt}>{new Intl.DateTimeFormat('en-US', {
      timeZone: row.timezone, weekday: 'short', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(row.startsAt))}</time></p>
    <div className="mt-2 flex flex-wrap items-start gap-3">
      <a className="bz-text-link" href={row.sourceUrl} target="_blank" rel="noopener noreferrer">Details from {row.sourceLabel}</a>
      <ActivityShareButton path={path} title={row.title} />
    </div>
  </article>;
}
