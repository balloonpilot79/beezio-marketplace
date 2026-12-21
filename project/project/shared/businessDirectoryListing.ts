import { publicWebUrl } from './publicWebUrl.ts';

export type BusinessDirectoryListing = {
  enabled: boolean;
  category: string;
  city: string;
  state: string;
  phone: string;
  hours?: string;
  website?: string;
  publicAddress?: string;
  zip?: string;
  serviceZips?: string;
};

export function readBusinessDirectoryListing(value: unknown): BusinessDirectoryListing | null {
  if (!value || typeof value !== 'object') return null;
  const listing = value as Partial<BusinessDirectoryListing>;
  if (listing.enabled !== true) return null;
  const clean = (input: unknown, max: number) => typeof input === 'string' ? input.trim().slice(0, max) : '';
  const category = clean(listing.category, 60);
  const city = clean(listing.city, 80);
  const state = clean(listing.state, 2).toUpperCase();
  const phone = clean(listing.phone, 24).replace(/\D/g, '');
  if (!category || !city || !/^[A-Z]{2}$/.test(state) || (phone && !/^(1)?\d{10}$/.test(phone))) return null;
  const hours = clean(listing.hours, 240);
  const website = publicWebUrl(listing.website);
  const publicAddress = clean(listing.publicAddress, 200);
  const rawZip = clean(listing.zip, 5);
  const zip = /^\d{5}$/.test(rawZip) ? rawZip : '';
  const serviceZips = Array.from(new Set(clean(listing.serviceZips, 1200).split(/[\s,]+/).filter(part => /^\d{5}$/.test(part)))).join(',');
  return { enabled: true, category, city, state, phone, ...(website ? { website } : {}), ...(hours ? { hours } : {}), ...(publicAddress ? { publicAddress } : {}), ...(zip ? { zip } : {}), ...(serviceZips ? { serviceZips } : {}) };
}
