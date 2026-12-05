export const directoryMarkets = {
  'ottumwa-ia': { city: 'Ottumwa', state: 'IA' },
  'daytona-beach-fl': { city: 'Daytona Beach', state: 'FL' },
  'fort-lauderdale-fl': { city: 'Fort Lauderdale', state: 'FL' },
  'oskaloosa-ia': { city: 'Oskaloosa', state: 'IA' },
} as const;
export type DirectoryMarket = string;

export const directoryCategories = {
  restaurants: 'Restaurants',
  retail: 'Retail stores',
  services: 'Local services',
  automotive: 'Automotive',
  vehicles: 'Vehicle dealerships',
  'real-estate': 'Real estate',
  'things-to-do': 'Things to do',
  lodging: 'Lodging',
} as const;
export type DirectoryCategory = keyof typeof directoryCategories;

export function isDirectoryMarket(value: string): value is DirectoryMarket {
  return value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/.test(value);
}

export function isDirectoryCategory(value: string): value is DirectoryCategory {
  return Object.prototype.hasOwnProperty.call(directoryCategories, value);
}

export function publishedDirectoryMarket(location: { city: string; state: string } | null, enabled: string | undefined) {
  if (!location?.city || !location.state || !enabled) return;
  const city = location.city.toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slug = city + '-' + location.state.trim().toLowerCase();
  return isDirectoryMarket(slug) && enabled.split(',').some(market => ['*', slug].includes(market.trim())) ? slug : undefined;
}
