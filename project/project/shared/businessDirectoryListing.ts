export type BusinessDirectoryListing = {
  enabled: boolean;
  category: string;
  city: string;
  state: string;
  phone: string;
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
  return { enabled: true, category, city, state, phone };
}
