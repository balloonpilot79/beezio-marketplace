export const sourcedTownCategories = { homes: 'Homes & Land', vehicles: 'Cars & Trucks', rentals: 'Rentals', stays: 'Places to Stay' } as const;
export type SourcedCategory = keyof typeof sourcedTownCategories;
export type SourcedTownListing = {
  id: string; category: SourcedCategory; title: string; price_cents: number | null; price_unit: string | null;
  beds: number | null; baths: number | null; model_year: number | null; make: string | null; model: string | null;
  source_name: string; source_url: string; checked_on: string; photo_url: string | null; photo_credit: string | null; photo_rights_url: string | null;
};
export function sourcedHttps(raw: string | null): string | undefined {
  try { const u = new URL(raw || ''); if (u.protocol === 'https:' && !u.username && !u.password) return u.href; } catch { /* invalid */ }
}
export function sourcedDetails(l: SourcedTownListing) {
  if (l.category === 'vehicles') return [l.model_year, l.make, l.model].filter(Boolean).join(' ');
  return [l.beds == null ? '' : l.beds + ' beds', l.baths == null ? '' : l.baths + ' baths'].filter(Boolean).join(' · ');
}
export function sourcedPrice(l: SourcedTownListing) {
  if (l.price_cents == null || !l.price_unit) return null;
  const p = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:l.price_cents % 100 ? 2 : 0}).format(l.price_cents / 100);
  return l.price_unit === 'total' ? p : p + ' ' + l.price_unit;
}
export const normalizeSourcedTitle = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g,'');
