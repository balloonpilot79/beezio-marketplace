export const directoryMarkets = {
  'ottumwa-ia': { city: 'Ottumwa', state: 'IA' },
  'daytona-beach-fl': { city: 'Daytona Beach', state: 'FL' },
  'fort-lauderdale-fl': { city: 'Fort Lauderdale', state: 'FL' },
  'oskaloosa-ia': { city: 'Oskaloosa', state: 'IA' },
} as const;
export type DirectoryMarket = keyof typeof directoryMarkets;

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

export function isDirectoryMarket(value: string): value is DirectoryMarket {
  return Object.prototype.hasOwnProperty.call(directoryMarkets, value);
}

export function isDirectoryCategory(value: string): value is DirectoryCategory {
  return Object.prototype.hasOwnProperty.call(directoryCategories, value);
}

export function publishedDirectoryMarket(location: { city: string; state: string } | null, enabled: string | undefined) {
  if (!location?.city || !location.state || !enabled) return;
  const slug = location.city.trim().toLowerCase().replace(/\s+/g, '-') + '-' + location.state.toLowerCase();
  return isDirectoryMarket(slug) && enabled.split(',').some(market => market.trim() === slug) ? slug : undefined;
}
