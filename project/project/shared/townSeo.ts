import { escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';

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

export function townSearchData(slug: string, value: unknown) {
  const data = value as { schema?: number; slug?: string; state?: string; name?: string; rows?: unknown[] } | null;
  const path = townPath(slug);
  if (!path) return;
  const state = slug.slice(-2).toUpperCase();
  const fallbackName = slug.slice(0, -3).split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  const ready = data?.schema === 1 && data.slug === slug && data.state === state &&
    typeof data.name === 'string' && data.name.trim() && data.name.length <= 120;
  const name = ready ? data.name!.trim() : fallbackName;
  const rows = ready && Array.isArray(data.rows) ? data.rows.slice(0, 24).flatMap(row => {
    if (!Array.isArray(row) || row.length !== 3) return [];
    const [label, category, street] = row;
    if (typeof label !== 'string' || !label.trim() || label.length > 200 ||
      typeof category !== 'string' || !Object.prototype.hasOwnProperty.call(categories, category) ||
      typeof street !== 'string' || street.length > 180) return [];
    return [[label.trim(), categories[category], street.trim()]];
  }) : [];
  const distinct = new Map(rows.map(row => [JSON.stringify([row[0].toLowerCase(), row[2].toLowerCase()]), row]));
  const place = escapeHtml(name + ', ' + state);
  const entries = Array.from(distinct.values(), ([label, category, street]) =>
    `<li><strong>${escapeHtml(label)}</strong> · ${escapeHtml(category)}${street ? ' · ' + escapeHtml(street) : ''}</li>`).join('');
  return {
    title: townSeoTitle(name, state),
    description: `Find local shops, services, restaurants and more in ${name}, ${state} on Beezio.`,
    canonical: SEARCH_ORIGIN + path,
    noindex: distinct.size < 15,
    content: `<h1>Local businesses in ${place}</h1>${entries ? `<ul>${entries}</ul><p>Map listings © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</p>` : '<p>Browse the Beezio business directory.</p>'}`,
  };
}
