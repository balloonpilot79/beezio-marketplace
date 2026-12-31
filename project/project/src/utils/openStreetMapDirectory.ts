import { directoryCategories, type DirectoryCategory, type DirectoryMarket } from '../../shared/directoryPilot';
import { isSavingsBrand } from '../../shared/savingsCatalog';
import type { PublicStore } from '../hooks/usePublicStores';

type BusinessIdentity = { name: string; address?: string | null; phone?: string | null };
export type MapBusiness = {
  id: string;
  name: string;
  address?: { line1?: string | null; city?: string; region?: string };
  website?: string | null;
  phone?: string | null;
  category: DirectoryCategory;
  page: number;
};
export type MapPage = { url: string; category: DirectoryCategory; page: number };

function normalizeName(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9 ]/g, ' ')
    .trim().replace(/\s+/g, ' ').replace(/\s+(?:llc|incorporated|inc|corp|corporation)$/, '');
}

function normalizeAddress(value?: string | null) {
  const street = value?.split(',')[0]?.trim();
  if (!street) return '';
  const aliases: Record<string, string> = { street: 'st', avenue: 'ave', road: 'rd', boulevard: 'blvd',
    drive: 'dr', lane: 'ln', court: 'ct', north: 'n', south: 's', east: 'e', west: 'w' };
  return normalizeName(street).split(' ').map(word => aliases[word] || word).join(' ');
}

function normalizePhone(value?: string | null) {
  const digits = value?.replace(/[^0-9]/g, '') || '';
  return /^1?\d{10}$/.test(digits) ? digits.slice(-10) : '';
}

export function removeKnownBusinesses(rows: MapBusiness[], stores: readonly BusinessIdentity[]) {
  const matchesByName = new Map<string, BusinessIdentity[]>();
  const matchesByPhone = new Map<string, BusinessIdentity[]>();
  const add = (business: BusinessIdentity) => {
    const name = normalizeName(business.name);
    const phone = normalizePhone(business.phone);
    matchesByName.set(name, [...(matchesByName.get(name) || []), business]);
    if (phone) matchesByPhone.set(phone, [...(matchesByPhone.get(phone) || []), business]);
  };
  stores.forEach(add);
  const ids = new Set<string>();
  return rows.filter(row => {
    if (ids.has(row.id)) return false;
    ids.add(row.id);
    const address = normalizeAddress(row.address?.line1);
    const name = normalizeName(row.name);
    const sameName = matchesByName.get(name)?.some(business => {
      const knownAddress = normalizeAddress(business.address);
      return !address || !knownAddress || address === knownAddress;
    });
    const phone = normalizePhone(row.phone);
    const sameAddressAndPhone = address && phone && matchesByPhone.get(phone)
      ?.some(business => normalizeAddress(business.address) === address);
    if (sameName || sameAddressAndPhone) return false;
    add({ name: row.name, address: row.address?.line1, phone: row.phone });
    return true;
  });
}

export function identitiesInTown(stores: readonly PublicStore[], city: string, state: string) {
  return stores.flatMap(store => {
    const directory = store.directory;
    return directory?.city.trim().toLowerCase() === city.trim().toLowerCase() && directory.state.toUpperCase() === state
      ? [{ name: store.name, address: directory.publicAddress, phone: directory.phone }]
      : [];
  });
}

async function readJson(url: string, signal: AbortSignal, cache?: RequestCache): Promise<unknown> {
  const response = await fetch(url, { signal, ...(cache ? { cache } : {}) });
  if (!response.ok) throw new Error('Directory listings unavailable');
  return response.json();
}

export async function readTownDirectorySnapshot(base: string, market: DirectoryMarket, signal: AbortSignal) {
  const root = `${base.replace(/\/$/, '')}/storage/v1/object/public/directory-public/v1/${market}/`;
  const response = await fetch(root + 'manifest.json', { signal });
  if (response.status === 404) return;
  if (response.status === 400) {
    const detail = await response.json().catch(() => null);
    if (String(detail?.statusCode) === '404') return;
  }
  if (!response.ok) throw new Error('Directory listings unavailable');
  const manifest = await response.json() as {
    schema_version?: number; market?: { slug: string; name?: string; state?: string }; version?: string;
    categories?: Partial<Record<DirectoryCategory, { pages?: string[] }>>;
    powerhouse_spotlight?: unknown;
    savings_brands?: unknown;
    homepage_highlights?: unknown;
  } | null;
  if (manifest?.schema_version !== 1 || manifest.market?.slug !== market ||
      typeof manifest.version !== 'string' || !/^[a-f0-9]{24}$/.test(manifest.version)) {
    throw new Error('Invalid directory manifest');
  }
  const pages = (Object.keys(directoryCategories) as DirectoryCategory[]).flatMap(category => {
    const paths = manifest.categories?.[category]?.pages;
    if (!Array.isArray(paths)) return [];
    return paths.map((path, index) => {
      if (path !== `${manifest.version}/${category}/${index + 1}.json`) throw new Error('Invalid directory page');
      return { url: root + path, category, page: index + 1 };
    });
  });
  const savingsBrands = Array.isArray(manifest.savings_brands) ? manifest.savings_brands.filter(isSavingsBrand) : undefined;
  const highlights = decodeTownHighlights(manifest.homepage_highlights, market, manifest.version, manifest.market.name || '', manifest.market.state || '');
  return { pages, market: manifest.market, spotlight: manifest.powerhouse_spotlight, savingsBrands, highlights };
}

export async function readMapPages(base: string, market: DirectoryMarket, signal: AbortSignal) {
  return (await readTownDirectorySnapshot(base, market, signal))?.pages;
}

export async function readMapBusinesses(page: MapPage, signal: AbortSignal, cache?: RequestCache): Promise<MapBusiness[]> {
  const data = await readJson(page.url, signal, cache);
  if (!Array.isArray(data)) throw new Error('Invalid directory listings');
  return data.flatMap(row => typeof row?.name === 'string' && row.name.trim() &&
    typeof row.id === 'string' && /^(?:node|way|relation)-\d+$/.test(row.id)
    ? [{ ...row, category: page.category, page: page.page } as MapBusiness] : []);
}

export function listingWebsite(value?: string | null) {
  try {
    const url = new URL(value || '');
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* Listing can be displayed without a website. */ }
}

export function listingPhone(value?: string | null) {
  return value && /^[+0-9(). xX-]{7,40}$/.test(value) ? normalizePhone(value) || undefined : undefined;
}

const highlightCategories = ['retail', 'restaurants'] as const;
const highlightCandidates = 12;
const highlightCache = new Map<string, MapBusiness[]>();
const townKey = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '';

export function validateTownHighlights(rows: readonly unknown[], city: string, state: string): MapBusiness[] {
  const accepted: MapBusiness[] = [];
  for (const category of highlightCategories) {
    const seen = new Set<string>();
    for (const item of rows) {
      const row = item as MapBusiness | null;
      if (!row || row.category !== category || row.page !== 1 || typeof row.id !== 'string' ||
          !/^(?:node|way|relation)-\d{1,20}$/.test(row.id) || seen.has(row.id) ||
          typeof row.name !== 'string' || !row.name.trim() || row.name.length > 200 ||
          !townKey(city) || townKey(row.address?.city) !== townKey(city) ||
          row.address?.region !== state) continue;
      const line1 = typeof row.address?.line1 === 'string' ? row.address.line1.slice(0, 180) : null;
      const phone = typeof row.phone === 'string' ? row.phone : null;
      seen.add(row.id);
      accepted.push({ id: row.id, name: row.name.trim(), address: { city, region: state, line1 },
        phone, category, page: 1 });
      if (seen.size === highlightCandidates) break;
    }
  }
  return accepted;
}

export function decodeTownHighlights(value: unknown, market: string, version: string, city: string, state: string) {
  const payload = value as { schema?: number; market?: string; version?: string; rows?: unknown[] } | null;
  if (payload?.schema !== 1 || payload.market !== market || payload.version !== version ||
      !Array.isArray(payload.rows) || payload.rows.length > highlightCandidates * highlightCategories.length) return;
  const rows = validateTownHighlights(payload.rows, city, state);
  if (rows.length !== payload.rows.length) return;
  return rows;
}

// Older manifests lack embedded highlights. Fetch only the first existing immutable
// JSON page for each relevant category, no RPC/DB and no extra manifest fetch.
export async function readLegacyTownHighlights(pages: readonly MapPage[], city: string, state: string, signal: AbortSignal) {
  const selected = highlightCategories.flatMap(category => {
    const page = pages.find(page => page.category === category && page.page === 1);
    return page ? [page] : [];
  });
  const results = await Promise.allSettled(selected.map(async page => {
    const cached = highlightCache.get(page.url);
    if (cached) return cached;
    const rows = validateTownHighlights(await readMapBusinesses(page, signal, 'force-cache'), city, state);
    if (!signal.aborted) {
      if (highlightCache.size >= 64) highlightCache.delete(highlightCache.keys().next().value!);
      highlightCache.set(page.url, rows);
    }
    return rows;
  }));
  return validateTownHighlights(results.flatMap(result => result.status === 'fulfilled' ? result.value : []), city, state);
}

export function townListingPath(directoryPath: string, business: MapBusiness) {
  return directoryPath + '/' + business.id + '?' + new URLSearchParams({category:business.category,page:String(business.page)});
}
