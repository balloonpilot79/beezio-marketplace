import { DEFAULT_PUBLIC_SHARE_IMAGE, escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';

export const townSeoStorage = 'https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/';
const marketPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/;
const categories: Record<string, string> = {
  restaurants: 'Restaurants', automotive: 'Automotive', services: 'Services',
  'things-to-do': 'Things to Do', vehicles: 'Vehicles', retail: 'Retail',
  'real-estate': 'Real Estate', lodging: 'Lodging',
};

export function townSeoTitle(name: string, state: string) {
  return `Shop Local in ${name}, ${state} — Local Businesses & Directory`;
}

export function townPath(slug: string) {
  if (slug.length > 100 || !marketPattern.test(slug)) return;
  return '/directory/' + slug.slice(-2) + '/' + slug.slice(0, -3);
}

export function townSitemapUrls(value: unknown) {
  const data = value as { schema?: number; processed?: Record<string, unknown> } | null;
  if (data?.schema !== 1 || !data.processed || typeof data.processed !== 'object' || Array.isArray(data.processed)) return [];
  return Object.entries(data.processed).sort(([a], [b]) => a.localeCompare(b)).flatMap(([slug, ready]) => {
    const path = townPath(slug);
    return ready === 1 && path ? [SEARCH_ORIGIN + path] : [];
  });
}

type GeoPoint = [number, number];
function point(value: unknown): GeoPoint | undefined {
  if (!Array.isArray(value) || value.length !== 2) return;
  const [lat, lon] = value;
  if (typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return [lat, lon];
}

const radians = (degrees: number) => degrees * Math.PI / 180;
function distanceMiles([aLat, aLon]: GeoPoint, [bLat, bLon]: GeoPoint) {
  const arc = Math.sin(radians(bLat - aLat) / 2) ** 2 +
    Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(radians(bLon - aLon) / 2) ** 2;
  return 3958.76 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, arc))));
}

export function nearbyTownLinks(slug: string, townPoint: unknown, value: unknown) {
  const origin = point(townPoint);
  const state = slug.slice(-2).toUpperCase();
  const data = value as { schema?: number; state?: string; towns?: Record<string, unknown> } | null;
  if (!origin || data?.schema !== 1 || data.state !== state || !data.towns ||
    typeof data.towns !== 'object' || Array.isArray(data.towns)) return [];
  return Object.entries(data.towns).flatMap(([nearby, row]) => {
    const path = townPath(nearby);
    if (!path || slug === nearby || nearby.slice(-2).toUpperCase() !== state || !Array.isArray(row) || row.length !== 3) return [];
    const [name, lat, lon] = row;
    const coords = point([lat, lon]);
    if (typeof name !== 'string' || !name.trim() || name.length > 120 || !coords) return [];
    const distance = distanceMiles(origin, coords);
    return distance <= 75 ? [{ path, name: name.trim(), distance }] : [];
  }).sort((a, b) => a.distance - b.distance || a.path.localeCompare(b.path)).slice(0, 5);
}

type TownSeoPreview = { schema: 1; slug: string; state: string; name: string; point?: unknown; rows: unknown[] };

export function validTownSeoPreview(slug: string, input: unknown): input is TownSeoPreview {
  const data = input as Partial<TownSeoPreview> | null;
  return Boolean(data?.schema === 1 && data.slug === slug && data.state === slug.slice(-2).toUpperCase() &&
    typeof data.name === 'string' && data.name.trim() && data.name.length <= 120 &&
    Array.isArray(data.rows) && data.rows.length <= 24 && renderedTownRows(data.rows).length === data.rows.length);
}

export function renderedTownRows(raw: unknown[]) {
  const rows = raw.slice(0, 24).flatMap(row => {
    if (!Array.isArray(row) || row.length !== 3) return [];
    const [label, category, street] = row;
    if (typeof label !== 'string' || !label.trim() || label.length > 200 ||
      typeof category !== 'string' || !Object.prototype.hasOwnProperty.call(categories, category) ||
      typeof street !== 'string' || street.length > 180) return [];
    return [[label.trim(), categories[category], street.trim()]];
  });
  return Array.from(new Map(rows.map(row => [JSON.stringify([row[0].toLowerCase(), row[2].toLowerCase()]), row])).values());
}

export function townSearchData(slug: string, value: unknown, nearbyIndex?: unknown) {
  const path = townPath(slug);
  if (!path) return;
  const state = slug.slice(-2).toUpperCase();
  const fallbackName = slug.slice(0, -3).split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  const data = validTownSeoPreview(slug, value) ? value : null;
  const name = data ? data.name.trim() : fallbackName;
  const rankCategory = (label: string) => label === 'Retail' || label === 'Restaurants' ? 0 : label === 'Things to Do' ? 1 : label === 'Services' || label === 'Lodging' ? 2 : 3;
  const distinct = data ? renderedTownRows(data.rows).sort((a,b) => rankCategory(a[1]) - rankCategory(b[1])) : [];
  const nearby = nearbyTownLinks(slug, data?.point, nearbyIndex);
  const nearbyHtml = nearby.length ? '<nav aria-label="Nearby town directories"><h2>Shop nearby</h2><ul>' +
    nearby.map(({ path, name }) => `<li><a href="${escapeHtml(path)}">${escapeHtml(name)}, ${state}</a></li>`).join('') +
    '</ul></nav>' : '';
  const featured = distinct.filter(([,category]) => rankCategory(category) < 3);
  const businesses = Array.from(new Set(Array.from(featured, ([business]) => business)))
    .filter(business => business.length <= 45).slice(0, 3);
  const description = [businesses, businesses.slice(0, 2)].filter(names => names.length >= 2)
    .map(names => `Explore ${name}, ${state} on Beezio, including ${new Intl.ListFormat('en-US').format(names)}.`)
    .find(text => text.length <= 160) ?? `Find local shops, services, restaurants and more in ${name}, ${state} on Beezio.`;
  const place = escapeHtml(name + ', ' + state);
  const entries = Array.from(distinct, ([label, category, street]) =>
    `<li><strong>${escapeHtml(label)}</strong> · ${escapeHtml(category)}${street ? ' · ' + escapeHtml(street) : ''}</li>`).join('');
  return {
    title: townSeoTitle(name, state),
    description,
    canonical: SEARCH_ORIGIN + path,
    noindex: distinct.length < 15,
    image: DEFAULT_PUBLIC_SHARE_IMAGE,
    ...(distinct.length >= 15 ? { schema: {
      '@context': 'https://schema.org', '@type': 'CollectionPage',
      name: townSeoTitle(name, state), url: SEARCH_ORIGIN + path,
      mainEntity: { '@type': 'ItemList', itemListElement: distinct.map(([label], i) => ({
        '@type': 'ListItem', position: i + 1, name: label,
      })) },
    } } : {}),
    content: `<h1>Local businesses in ${place}</h1>${entries ? `<ul>${entries}</ul><p>Map listings © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</p>` : '<p>Coming to your town soon. Explore the Beezio marketplace while local listings are added.</p>'}${nearbyHtml}<nav aria-label="Beezio local and shared savings"><a href="/national-deals">Browse national and regional savings</a> · <a href="/signup?intent=community&amp;city=${encodeURIComponent(name)}&amp;state=${state}">List your local business free</a></nav><p><a href="/site-index?state=${state}">Browse more town directories in ${state}</a></p>`,
  };
}
