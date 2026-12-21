import { isDirectoryCategory } from './directoryPilot.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, escapeHtml, plainText, SEARCH_ORIGIN } from './searchMetadata.ts';
import { townPath } from './townSeo.ts';
import { publicWebUrl } from './publicWebUrl.ts';

export function businessBucketIndex(value: unknown, slug: string, version: string, id: string) {
  const data = value as { schema?: number; slug?: string; version?: string; buckets?: unknown } | null;
  if (data?.schema !== 2 || data.slug !== slug || data.version !== version || typeof data.buckets !== 'number' ||
      ![2, 4, 8, 16, 32, 64, 128].includes(data.buckets) || !/^(?:way|node|relation)-[0-9]{1,20}$/.test(id)) return;
  let hash = 0;
  for (const char of id) hash = (hash * 33 + char.charCodeAt(0)) % data.buckets;
  return hash;
}

export function businessLocationIndex(value: unknown, slug: string, version: string, id: string) {
  const data = value as { schema?: number; slug?: string; version?: string; listings?: Record<string, unknown> } | null;
  if (data?.schema !== 1 || data.slug !== slug || data.version !== version || !data.listings ||
      typeof data.listings !== 'object' || Array.isArray(data.listings)) return;
  const row = Object.prototype.hasOwnProperty.call(data.listings, id) ? data.listings[id] : undefined;
  if (row === undefined) return null;
  if (!Array.isArray(row) || row.length !== 3 || typeof row[0] !== 'string' || !isDirectoryCategory(row[0]) ||
      !Number.isSafeInteger(row[1]) || row[1] < 1 || row[1] > 1000 || (typeof row[2] !== 'boolean' && row[2] !== 0 && row[2] !== 1)) return;
  return { category: row[0], page: row[1] as number, indexable: row[2] === true || row[2] === 1 };
}

type Listing = { name?: unknown; city?: unknown; state?: unknown; address?: unknown; category?: unknown; page?: unknown; indexable?: boolean; stable?: boolean; directory?: { category?: unknown; phone?: unknown; website?: unknown } | null };
export function businessSearchPage(market: string, id: string, row?: Listing) {
  const parent = townPath(market);
  if (!parent) return;
  const name = plainText(row?.name), city = plainText(row?.city), state = plainText(row?.state);
  const address = plainText(row?.address), category = plainText(row?.directory?.category);
  const website = publicWebUrl(row?.directory?.website);
  const publicPhone = typeof row?.directory?.phone === 'string' && /^1?\d{10}$/.test(row.directory.phone) ? row.directory.phone : '';
  const canonical = SEARCH_ORIGIN + parent + '/' + id;
  const title = name ? `${name} in ${city}, ${state} | Beezio` : 'Business listing unavailable | Beezio';
  const description = name ? [name, [city,state].join(', '), category, address].filter(Boolean).join(' · ').slice(0, 160) : 'This public business listing is not currently available.';
  const noindex = !row?.stable || !row.indexable || !name || !city || !address || !category;
  const compatibility = !row?.stable && typeof row?.category === 'string' && Number.isInteger(row.page)
    ? '?' + new URLSearchParams({ category: row.category, page: String(row.page) }) : '';
  const claim = row && typeof row.category === 'string' && Number.isInteger(row.page)
    ? '/business/claim?' + new URLSearchParams({ market, listing: id, category: row.category, page: String(row.page) }) : '';
  const contacts = [
    website && `<a href="${escapeHtml(website)}" rel="nofollow">Official website</a>`,
    publicPhone && `<a href="tel:${publicPhone}">Call business</a>`,
  ].filter(Boolean);
  return { title, description, shareLabel:name?'Local business: '+name:undefined, canonical: canonical + compatibility, noindex, image: DEFAULT_PUBLIC_SHARE_IMAGE,
    content: `<h1>${escapeHtml(name || 'Business listing unavailable')}</h1><p>${escapeHtml(description)}</p>${contacts.length ? `<p>${contacts.join(' · ')}</p>` : ''}<p><a href="${parent}">Browse ${escapeHtml(city || 'local')} businesses</a>${claim ? ` · <a href="${escapeHtml(claim)}">Claim this business free</a>` : ''}</p>${name ? '<p>Map listing © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</p>' : ''}`,
    ...(!noindex ? { schema: { '@context': 'https://schema.org', '@type': 'LocalBusiness', '@id': canonical + '#business', url: canonical,
      name, address: { '@type': 'PostalAddress', streetAddress: address, addressLocality: city, addressRegion: state, addressCountry: 'US' } } } : {}),
  };
}
