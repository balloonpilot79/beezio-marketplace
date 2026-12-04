export const LOCAL_DIRECTORY_PAGE = '/local-directory/index.html';

export const directoryCategories = {
  restaurants: 'Restaurants',
  retail: 'Retail stores',
  services: 'Local services',
  automotive: 'Automotive',
  vehicles: 'Vehicle dealerships',
  'real-estate': 'Real estate',
  'things-to-do': 'Things to do',
} as const;
export type DirectoryCategory = keyof typeof directoryCategories;

export const directoryMarkets = {
  'ottumwa-ia': { city: 'Ottumwa', state: 'IA' },
  'daytona-beach-fl': { city: 'Daytona Beach', state: 'FL' },
  'fort-lauderdale-fl': { city: 'Fort Lauderdale', state: 'FL' },
  'oskaloosa-ia': { city: 'Oskaloosa', state: 'IA' },
} as const;
export type DirectoryMarket = keyof typeof directoryMarkets;

export type DirectoryManifest = {
  schema_version: number;
  market: { slug: string };
  version: string;
  listing_count: number;
  categories: Partial<Record<DirectoryCategory, { count: number; pages: string[] }>>;
};

export function isDirectoryMarket(slug: string): slug is DirectoryMarket {
  return Object.prototype.hasOwnProperty.call(directoryMarkets, slug);
}

export function getPublishedDirectoryMarket(
  location: { city: string; state: string } | null | undefined,
  enabledMarkets: string | undefined,
): DirectoryMarket | undefined {
  if (!location?.city || !location.state || !enabledMarkets) return;
  const city = location.city.trim().toLowerCase().replace(/\s+/g, '-');
  const slug = `${city}-${location.state.trim().toLowerCase()}`;
  if (isDirectoryMarket(slug) && enabledMarkets.split(',').some(market => market.trim() === slug)) {
    return slug;
  }
}

export function directoryPilotPath(market: DirectoryMarket, category?: DirectoryCategory) {
  const query = new URLSearchParams({ market });
  if (category) query.set('category', category);
  return `${LOCAL_DIRECTORY_PAGE}?${query}`;
}

export function directorySnapshotRoot(supabaseUrl: string, market: DirectoryMarket) {
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/directory-public/v1/${market}/`;
}

export function isDirectoryManifest(data: unknown, market: DirectoryMarket): data is DirectoryManifest {
  const manifest = data as Partial<DirectoryManifest> | null;
  return manifest?.schema_version === 1 &&
    manifest.market?.slug === market &&
    typeof manifest.version === 'string' && /^[a-f0-9]{24}$/.test(manifest.version) &&
    typeof manifest.listing_count === 'number' && Number.isSafeInteger(manifest.listing_count) &&
    manifest.listing_count > 0 &&
    Boolean(manifest.categories && typeof manifest.categories === 'object');
}
