import { cityData } from './reviewedTownEditorial.js';
import { contentSlug, townContentPath, validContentId } from './townContentPaths.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, publicSocialImage, escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';

type Row = [string, string, string, string, string, string, string];
const extraEvents: Record<string, Row[]> = {
  'fort-lauderdale-fl': [
    ['galleria-rose-singers','Free Holiday Music Showcase: The Rose Singers','Galleria Fort Lauderdale · Level 2 near Macy’s','Sat, Dec. 19 · noon–2 p.m. ET','Free live holiday music by the Rose Singers of Coral Reef High.','https://galleriamall-fl.com/events/45631-free-holiday-music-showcase-live-carolers-in-fort-lauderdale','2026-12-19T14:00:00-05:00'],
    ['nobe-sunday-block-party','NoBe Sunday Block Party','Fishtales On 33rd · 3355 NE 33rd St','Sun, Dec. 20 · 5–9 p.m. ET','Free outdoor live music in Fort Lauderdale’s North Beach neighborhood.','https://www.fortlauderdale.gov/Explore-FTL/Event-Calendar/NoBe-Sunday-Block-Party','2026-12-20T21:00:00-05:00'],
  ],
};

export function townReviewedEvents(state: string | undefined, city: string | undefined, now = Date.now()) {
  if (!state || !city || !validContentId(city) || !/^[a-z]{2}$/i.test(state)) return;
  const market = Object.hasOwn(cityData, city) ? cityData[city as keyof typeof cityData] : undefined;
  const cfg = market && ('state' in market && market.state || 'FL') === state.toUpperCase() ? market : undefined;
  const area = { city: cfg?.name || city.split('-').map(part => part[0]?.toUpperCase() + part.slice(1)).join(' '), state: state.toUpperCase() };
  const townPath = '/directory/' + state.toLowerCase() + '/' + city;
  const path = townPath + '/events';
  const rows: Row[] = [...(cfg?.extra.events as Row[] ?? []), ...(extraEvents[city + '-' + state.toLowerCase()] ?? [])];
  const events = rows.filter(([id, , , , , url, ends]) => validContentId(id) && /^https:\/\//.test(url) && Date.parse(ends) > now)
    .map(([id, title, place, when, description, url, ends]) => ({id, title, place, when, description, url, ends, path: path + '/' + id}))
    .sort((a,b) => Date.parse(a.ends) - Date.parse(b.ends));
  return { area, path, townPath, events };
}

export function townReviewedEventSitemapUrls(now = Date.now()) {
  const markets = new Set([...Object.values(cityData).map(cfg => contentSlug(cfg.name) + '-' + ('state' in cfg && cfg.state || 'FL').toLowerCase()), ...Object.keys(extraEvents)]);
  return [...markets].flatMap(market => {
    const page = townReviewedEvents(market.slice(-2), market.slice(0, -3), now);
    return page?.events.length ? [page.path, ...page.events.map(event => event.path)].map(path => SEARCH_ORIGIN + path) : [];
  });
}

export function townReviewedEventSearchData(state: string, city: string, now = Date.now(), id?: string) {
  const page = townReviewedEvents(state, city, now);
  if (!page) return;
  const event = id ? page.events.find(row => row.id === id) : undefined;
  const visible = id ? (event ? [event] : []) : page.events;
  const reviewedEventPhotos:Record<string,string> = {
    'daytona-beach-fl:nyes-main-street':'/daytona-market/events/main-street-pier.webp',
    'daytona-beach-fl:rolex-24':'/daytona-market/events/rolex-24-2023.webp',
  };
  const eventPhoto=event&&reviewedEventPhotos[city+'-'+state.toLowerCase()+':'+event.id];
  const heading = id ? (event?.title || 'Event no longer listed') : 'Upcoming Events in ' + page.area.city;
  return {
    title: heading + ', ' + page.area.state + ' | Beezio',
    shareLabel:event?'At: '+event.place:undefined,
    description: event ? [event.when, event.place, event.description].join(' · ') : 'Find current local events in ' + page.area.city + '.',
    canonical: SEARCH_ORIGIN + (townContentPath(page.area, 'events', id) ?? page.path),
    noindex: !visible.length, missing: Boolean(id && !event),
    image: publicSocialImage(eventPhoto) || DEFAULT_PUBLIC_SHARE_IMAGE,
    content: `<nav><a href="${page.townPath}">Town guide</a> · <a href="${page.path}">Upcoming events</a></nav><h1>${escapeHtml(heading)}</h1>` +
      (visible.map(row => `<article>${id ? '' : `<h2><a href="${row.path}">${escapeHtml(row.title)}</a></h2>`}<p>${escapeHtml(row.when)} · ${escapeHtml(row.place)}</p><p>${escapeHtml(row.description)}</p><p><a href="${escapeHtml(row.url)}">See organizer details</a></p></article>`).join('') ||
        '<p>No currently listed events on this page.</p>'),
  };
}
