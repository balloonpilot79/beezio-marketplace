import { cityData } from './reviewedTownEditorial.js';
import { contentSlug, townContentPath, validContentId } from './townContentPaths.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, publicSocialImage, escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';

type Row = [string, string, string, string, string, string, string];
const extraEvents: Record<string, Row[]> = {
  // Source-linked factual event picks checked 2026-12-23; no copied photos or merchant ownership claims.
  "ottumwa-ia": [
    ["wapello-wildlife-weekend-2027","Wapello County Wildlife Weekend","Bridge View Center · 102 Church St.","Sat, Jan. 9, 2027 · 9 a.m.–1 p.m. CT","Meet local conservation groups, watch for eagles by the river and attend wildlife presentations. Admission is not stated on the venue page; check organizer details.","https://www.bridgeviewcenter.com/events/wapello_countys_wildlife_weekend_2027_01_09/","2027-01-09T13:00:00-06:00"],
  ],
  "pella-ia": [
    ["downtown-chocolate-walk-2027","Downtown Pella Chocolate Walk","Downtown Pella · Franklin and Main Streets","Sat, Jan. 30, 2027 · 10 a.m.–4:30 p.m. CT","Visit more than 15 participating stops. Tickets are $24 at the early-bird rate through Jan. 18, then $26. Check organizer availability.","https://visitpella.com/events/chocolate_walk/2027-01-30","2027-01-30T16:30:00-06:00"],
  ],
  "daytona-beach-fl": [
    ["daytona-kartweek-2026","Daytona KartWeek","Daytona International Speedway","Dec. 27–30, 2026 · ET; session times vary","Kart racing across multiple disciplines. Check race-day schedules and spectator admission with the event organizer.","https://www.worldkarting.com/daytona-kartweek/","2026-12-31T00:00:00-05:00"],
  ],
  "gatlinburg-tn": [
    ["winter-magic-2026-27","Gatlinburg Winter Magic","Downtown Gatlinburg and the Parkway","Through Feb. 15, 2027 · ET","Explore seasonal light displays on foot or by car. Check the official tourism guide for routes and current details.","https://www.gatlinburg.com/event/gatlinburg-winter-magic/26/","2027-02-16T00:00:00-05:00"],
  ],
  "alpena-mi": [
    ["thunder-bay-film-launch-2027","Thunder Bay International Film Festival Launch Party","PIFCider · 205 W Chisholm St.","Thu, Jan. 14, 2027 · 6–8 p.m. ET","Preview festival films at the cider shop. The published event offers 20% off festival tickets at the launch; entry price is not stated.","https://www.visitalpena.com/events/thunder-bay-international-film-festival-kick-off-party/","2027-01-14T20:00:00-05:00"],
  ],
  "detroit-lakes-mn": [
    ["fresh-tracks-fireworks-2027","Fresh Tracks & Fireworks","Detroit Mountain · 29409 170th St.","Fri, Jan. 1, 2027 · 10 a.m.–9 p.m. CT","Skiing and tubing, evening live music and fireworks at 8:15 p.m. Activity tickets and hours vary; check the venue for conditions and pricing.","https://visitdetroitlakes.com/events/new-years-fireworks-jan-1/","2027-01-01T21:00:00-06:00"],
  ],
  "elkhorn-wi": [
    ["barnyard-bargain-bonanza-2027","Barnyard Bargain Bonanza Indoor Flea Market","Walworth County Fairgrounds Activity Center · 411 E Court St.","Sat, Jan. 23, 2027 · 8 a.m.–3 p.m. CT","Browse an indoor market in the heated Activity Center. Admission and parking are free.","https://www.walworthcountyfairgrounds.com/events/2027/barnyard-bargain-bonanza","2027-01-23T15:00:00-06:00"],
  ],
  "knoxville-tn": [
    ["peppermint-trail-2026-27","Downtown Knoxville Peppermint Trail","Participating downtown businesses","Through Jan. 3, 2027 · ET; merchant hours vary","Explore seasonal treats, drinks and gifts from participating shops and restaurants. Purchases are optional; check each merchant's prices and hours.","https://www.downtownknoxville.org/holiday/peppermint/","2027-01-04T00:00:00-05:00"],
  ],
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
