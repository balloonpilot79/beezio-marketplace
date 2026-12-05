import type { ListingKind } from '../../shared/classifiedListings';

export const inventoryImportMaxRows = 25;
export const inventoryImportMaxBytes = 250_000;

export function parseInventoryUpload(text: string): unknown[] {
  if (new TextEncoder().encode(text).byteLength > inventoryImportMaxBytes) {
    throw new Error('Use a JSON file up to 250 KB.');
  }
  let input: unknown;
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('The file is not valid JSON. Use the template format.');
  }
  if (!Array.isArray(input) || input.length < 1 || input.length > inventoryImportMaxRows) {
    throw new Error('Use a JSON array with 1–25 inventory records.');
  }
  if (input.some(record => !record || typeof record !== 'object' || Array.isArray(record))) {
    throw new Error('Each inventory record must be a JSON object.');
  }
  return input;
}

export function inventoryImportTemplate(kind: ListingKind): string {
  const listing = {
    inventory_id: 'replace-with-your-listing-id',
    category: kind === 'property' ? 'homes' : 'cars',
    title: kind === 'property' ? 'Replace with your property title' : 'Replace with your vehicle title',
    description: 'Replace with your real listing description.',
    price_cents: 0,
    city: 'Your City',
    state: 'ST',
    zip: '00000',
    photos: [] as string[],
    ...(kind === 'property' ? { agent_name: 'Your Name' } : {}),
    contact_email: '',
    details: kind === 'property'
      ? { bedrooms: '', bathrooms: '', sqft: '' }
      : { year: '', make: '', model: '', mileage: '', condition: 'Used' },
  };
  return JSON.stringify([listing], null, 2);
}
