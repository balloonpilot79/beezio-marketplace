import { countyPath, isCountyPath } from './granvilleGuide.ts';
import { SEARCH_ORIGIN, DEFAULT_PUBLIC_SHARE_IMAGE, escapeHtml } from './searchMetadata.ts';
import { townSitemapUrls } from './townSeo.ts';
import { isStateCode, stateLabel } from './usStateNames.ts';
export { siteIndexState } from './usStateNames.ts';

export const siteIndexPath = '/site-index';
export const stateIndexPath = (code: string) => siteIndexPath + '?state=' + code;

export function searchableTowns(value: unknown) {
  const groups = new Map<string, {slug: string; path: string}[]>();
  for (const url of townSitemapUrls(value).concat(SEARCH_ORIGIN + countyPath)) {
    const path = new URL(url).pathname;
    const [, , state, slug] = path.split('/');
    const code = state?.toUpperCase();
    if (!code || !isStateCode(code) || !slug || (isCountyPath(code, slug) && path !== countyPath)) continue;
    const towns = groups.get(code) || [];
    if (!towns.some(town => town.path === path)) towns.push({ slug, path });
    groups.set(code, towns);
  }
  return groups;
}

export function siteIndexSearchData(value: unknown, code: string, namesValue?: unknown) {
  if (!value || typeof value !== 'object' || (value as { schema?: number }).schema !== 1 ||
      !(value as { processed?: unknown }).processed || typeof (value as { processed?: unknown }).processed !== 'object' ||
      Array.isArray((value as { processed?: unknown }).processed)) return;
  const groups = searchableTowns(value);
  if (!groups.size) return;
  const states = Array.from(groups.keys()).sort((a,b) => stateLabel(a).localeCompare(stateLabel(b)));
  const stateLinks = '<nav aria-label="Browse directories by state"><h2>Browse by state</h2><ul>' +
    states.map(state => '<li><a href="' + stateIndexPath(state) + '">' + escapeHtml(stateLabel(state)) + '</a></li>').join('') + '</ul></nav>';
  const towns = groups.get(code);
  // Missing eligible towns can still be browsed in the existing interactive
  // index; don't pretend an empty state page is a search landing page.
  const state = towns?.length ? stateLabel(code) : '';
  const active = state ? code : '';
  const raw = namesValue as {schema?: number; state?: string; towns?: unknown[]} | null;
  const names = new Map<string, string>();
  if (raw?.schema === 1 && raw.state === active && Array.isArray(raw.towns)) {
    for (const row of raw.towns) {
      if (Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' &&
          typeof row[1] === 'string' && row[1].trim() && row[1].length <= 120) names.set(row[0], row[1].trim());
    }
  }
  const display = (slug: string) => names.get(slug) ?? slug.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  const townLinks = state && towns ? '<h2>Town directories in ' + escapeHtml(state) + '</h2><ul>' +
    towns.slice().sort((a,b) => display(a.slug).localeCompare(display(b.slug))).map(town => '<li><a href="' + escapeHtml(town.path) + '">' + escapeHtml(display(town.slug)) + ', ' + code + '</a></li>').join('') + '</ul>' : '';
  const heading = state ? 'Local business directories in ' + state : 'Browse local business directories by state';
  const description = state ? 'Find local shops, restaurants, deals and services in published ' + state + ' town directories on Beezio.' :
    'Choose a state and find local businesses, shops, restaurants, deals and services in published Beezio town directories.';
  const canonical = SEARCH_ORIGIN + (active ? stateIndexPath(active) : siteIndexPath);
  return { title: heading + ' | Beezio', description, canonical, image: DEFAULT_PUBLIC_SHARE_IMAGE,
    content: '<h1>' + escapeHtml(heading) + '</h1><p>' + escapeHtml(description) + '</p>' +
      (active ? '<p><a href="' + siteIndexPath + '">All states</a></p>' : '') + townLinks + stateLinks,
    schema: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: heading, url: canonical } };
}
