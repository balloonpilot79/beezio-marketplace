import { activityPath, type ActivityKind } from '../../../shared/publicBusinessActivity';
import { escapeHtml, SEARCH_ORIGIN } from '../../../shared/searchMetadata';

type Coordinates = readonly [number, number];
export type NewsletterItem = {
  kind: ActivityKind;
  id: string;
  title: string;
  city: string;
  state: string;
  zip: string;
  starts_at: string;
  ends_at: string;
};

export function parseNewsletterCoordinates(csv: string) {
  const coordinates = new Map<string, Coordinates>();
  for (const line of csv.split('\n')) {
    const [zip, lat, lon] = line.trim().split(',');
    if (/^\d{5}$/.test(zip) && lat && lon && Number.isFinite(+lat) && Number.isFinite(+lon)) {
      coordinates.set(zip, [+lat, +lon]);
    }
  }
  return coordinates;
}

function miles(a: Coordinates, b: Coordinates) {
  const rad = Math.PI / 180;
  const chord = Math.sin((b[0] - a[0]) * rad / 2) ** 2
    + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(chord)));
}

export function selectNewsletterItems(zip: string, items: NewsletterItem[], coordinates: Map<string, Coordinates>) {
  const origin = coordinates.get(zip);
  const nearby = items.flatMap(item => {
    const destination = coordinates.get(item.zip);
    const distance = item.zip === zip ? 0 : origin && destination ? miles(origin, destination) : Infinity;
    return distance <= 25 ? [{ item, distance }] : [];
  }).sort((a, b) => a.distance - b.distance || a.item.starts_at.localeCompare(b.item.starts_at));
  return [
    ...nearby.filter(entry => entry.item.kind === 'deals').slice(0, 4),
    ...nearby.filter(entry => entry.item.kind === 'events').slice(0, 4),
  ].map(entry => entry.item);
}

export function buildLocalNewsletter(zip: string, items: NewsletterItem[], token: string, mailingAddress: string) {
  const unsubscribe = SEARCH_ORIGIN + '/newsletter#unsubscribe=' + token;
  const oneClick = SEARCH_ORIGIN + '/.netlify/functions/local-newsletter?action=unsubscribe&token=' + token;
  const subject = `New deals and events near ${zip} | Beezio`;
  const groups = [
    { kind: 'deals', heading: 'Local deals' },
    { kind: 'events', heading: 'Upcoming events' },
  ].map(group => {
    const entries = items.filter(item => item.kind === group.kind).map(item => {
      const path = SEARCH_ORIGIN + activityPath(item.kind, item.id);
      return `<li style="margin-bottom:12px"><a href="${escapeHtml(path)}">${escapeHtml(item.title)}</a><br>${escapeHtml([item.city, item.state].filter(Boolean).join(', '))}</li>`;
    });
    return entries.length ? `<h2>${group.heading}</h2><ul>${entries.join('')}</ul>` : '';
  }).join('');
  return {
    subject,
    html: `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto"><h1>What’s new near ${escapeHtml(zip)}</h1>${groups}<p>Beezio Local Marketplace · Promotional updates you subscribed to.</p><p>${escapeHtml(mailingAddress).replace(/\n/g, '<br>')}</p><p><a href="${unsubscribe}">Unsubscribe</a></p></div>`,
    headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}
