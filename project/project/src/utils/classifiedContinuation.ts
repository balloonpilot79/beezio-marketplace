import { categories, type ListingKind } from '../../shared/classifiedListings';
import { normalizeUsState } from './locationMatching';
import type { DirectoryLocation } from './directoryLocation';

const root = '/business/listings';
const safeCity = (city: string) => city.length <= 80 && /^[\p{L}\p{M}\d .'’()-]+$/u.test(city);
const categoryAllowed = (kind: ListingKind, category: string) => Object.prototype.hasOwnProperty.call(categories[kind], category);

/** Untrusted browsing hints only. Never an identifier, entitlement or write authorization. */
export function classifiedListingEntry(kind: ListingKind, location: DirectoryLocation | null, category = ''): string {
  const query = new URLSearchParams({ kind });
  if (categoryAllowed(kind, category)) query.set('category', category);
  const state = normalizeUsState(location?.state);
  const city = (location?.city || '').trim();
  if (state) {
    query.set('state', state);
    if (safeCity(city)) {
      query.set('city', city);
      if (/^\d{5}$/.test(location?.zip || '')) query.set('zip', location!.zip);
    }
  }
  return root + '?' + query;
}

/** Carry only known classified form entry points through auth. No arbitrary private routes. */
export function classifiedListingContinuation(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith(root + '?') || value.length > 600 || /[#\\\r\n]/.test(value)) return null;
  const params = new URLSearchParams(value.slice(root.length + 1));
  if ([...params.keys()].some(key => !['kind', 'category', 'state', 'city', 'zip'].includes(key) || params.getAll(key).length !== 1)) return null;
  const kind = params.get('kind');
  if (kind !== 'vehicle' && kind !== 'property') return null;
  const category = params.get('category') || '';
  const state = params.get('state') || '';
  const city = params.get('city') || '';
  const zip = params.get('zip') || '';
  if ((params.has('category') && !categoryAllowed(kind, category)) ||
      (params.has('state') && (!state || normalizeUsState(state) !== state)) ||
      (params.has('city') && (!state || !safeCity(city) || city.trim() !== city)) ||
      (params.has('zip') && (!city || !/^\d{5}$/.test(zip)))) return null;
  return classifiedListingEntry(kind, { state, city, zip }, category);
}
