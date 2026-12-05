import { directoryCategories, type DirectoryCategory, type DirectoryMarket } from '../../shared/directoryPilot';
import type { PublicStore } from '../hooks/usePublicStores';

type BusinessIdentity = { name: string; address?: string | null; phone?: string | null };
export type MapBusiness = {
  id: string;
  name: string;
  address?: { line1?: string | null; city?: string; region?: string };
  website?: string | null;
  phone?: string | null;
  category: DirectoryCategory;
  snapshotCategory?: DirectoryCategory;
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

async function readJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Directory listings unavailable');
  return response.json();
}

export async function readMapPages(base: string, market: DirectoryMarket, signal: AbortSignal) {
  const root = `${base.replace(/\/$/, '')}/storage/v1/object/public/directory-public/v1/${market}/`;
  const response = await fetch(root + 'manifest.json', { signal });
  if (response.status === 404) return;
  if (response.status === 400) {
    const detail = await response.json().catch(() => null);
    if (String(detail?.statusCode) === '404') return;
  }
  if (!response.ok) throw new Error('Directory listings unavailable');
  const manifest = await response.json() as {
    schema_version?: number; market?: { slug: string }; version?: string;
    categories?: Partial<Record<DirectoryCategory, { pages?: string[] }>>;
  } | null;
  if (manifest?.schema_version !== 1 || manifest.market?.slug !== market ||
      typeof manifest.version !== 'string' || !/^[a-f0-9]{24}$/.test(manifest.version)) {
    throw new Error('Invalid directory manifest');
  }
  return (Object.keys(directoryCategories) as DirectoryCategory[]).flatMap(category => {
    const paths = manifest.categories?.[category]?.pages;
    if (!Array.isArray(paths)) return [];
    return paths.map((path, index) => {
      if (path !== `${manifest.version}/${category}/${index + 1}.json`) throw new Error('Invalid directory page');
      return { url: root + path, category, page: index + 1 };
    });
  });
}

// Older manifests put accommodations in Things to Do and omitted the OSM tags
// from the public cards. Offer recognizable entries while towns are refreshed.
const legacyLodgingName = /\b(?:hotel|motel|inn|lodge|resort|hostel|guest house|bed (?:and|&) breakfast)\b|\b(?:americinn|super\s*8|microtel)\b/i;
const legacyNonLodgingName = /\b(?:museum|theat(?:er|re)|historic site|trailer park|bowling|cinema)\b/i;

export function looksLikeLegacyLodging(name: string) {
  return (legacyLodgingName.test(name) || /^hampton(?: by hilton)?$/i.test(name.trim())) && !legacyNonLodgingName.test(name);
}

export function directoryPagesForCategory(pages: MapPage[], category?: DirectoryCategory) {
  const matching = category ? pages.filter(page => page.category === category) : pages;
  return category === 'lodging' && matching.length === 0
    ? pages.filter(page => page.category === 'things-to-do') : matching;
}

export function mapBusinessesForCategory(businesses: MapBusiness[], category?: DirectoryCategory) {
  return category === 'lodging'
    ? businesses.flatMap(business => business.category === 'lodging' ? [business]
      : business.category === 'things-to-do' && looksLikeLegacyLodging(business.name)
        ? [{ ...business, category, snapshotCategory: business.category }] : [])
    : businesses;
}

export async function readMapBusinesses(page: MapPage, signal: AbortSignal): Promise<MapBusiness[]> {
  const data = await readJson(page.url, signal);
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
