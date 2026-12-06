import Papa from 'papaparse';
import type { ListingKind } from '../../shared/classifiedListings';

export const inventoryImportMaxRows = 25;
export const inventoryImportMaxBytes = 250_000;

const vehicleFields = [
  'inventory_id', 'category', 'title', 'description', 'price_cents', 'city', 'state', 'zip',
  'county', 'address', 'contact_email', 'contact_phone', 'external_url', 'test_drive_url', 'availability',
] as const;
const vehicleDetails = ['year', 'make', 'model', 'trim', 'mileage', 'condition', 'transmission', 'fuel', 'vin'] as const;
const vehiclePhotos = Array.from({ length: 8 }, (_, index) => `photo_${index + 1}`);
const vehicleHeaders = [...vehicleFields, ...vehicleDetails, ...vehiclePhotos];
const requiredVehicleHeaders = [
  'inventory_id', 'category', 'title', 'description', 'price_cents', 'city', 'state', 'zip',
  'year', 'make', 'model', 'mileage', 'condition',
];

function parseVehicleCsv(text: string): unknown[] {
  const parsed = Papa.parse<string[]>(text, { delimiter: ',', skipEmptyLines: 'greedy', dynamicTyping: false });
  if (parsed.errors.length) throw new Error('The CSV has an invalid quoted field. Use the CSV template.');
  const [rawHeaders = [], ...records] = parsed.data;
  const headers = rawHeaders.map(value => value.trim().toLowerCase());
  if (headers.some(key => !vehicleHeaders.includes(key)) || new Set(headers).size !== headers.length) {
    throw new Error('The CSV has an unknown, blank, or repeated column. Use the CSV template.');
  }
  if (!requiredVehicleHeaders.every(key => headers.includes(key)) ||
    !(headers.includes('contact_email') || headers.includes('contact_phone'))) {
    throw new Error('The CSV is missing required columns. Use the CSV template and include a contact email or phone.');
  }
  if (records.length < 1 || records.length > inventoryImportMaxRows) {
    throw new Error('Use 1–25 vehicle records, plus the CSV header.');
  }
  return records.map((fields, index) => {
    if (fields.length !== headers.length) {
      throw new Error(`Record ${index + 1}: expected ${headers.length} columns. Use quotes around commas or line breaks.`);
    }
    const cells = new Map(headers.map((key, offset) => [key, fields[offset].trim()]));
    const amount = cells.get('price_cents') ?? '';
    if (!/^\d{1,10}$/.test(amount)) throw new Error(`Record ${index + 1}: use whole cents in price_cents (123400 = $1,234.00).`);

    const listing: Record<string, unknown> = {};
    for (const key of vehicleFields) {
      const value = cells.get(key);
      if (value) listing[key] = value;
    }
    listing.price_cents = Number(amount);
    listing.details = Object.fromEntries(vehicleDetails.flatMap(key => {
      const value = cells.get(key);
      return value ? [[key, value]] : [];
    }));
    listing.photos = vehiclePhotos.map(key => cells.get(key)).filter(Boolean);
    return listing;
  });
}

export function parseInventoryUpload(text: string, format: 'json' | 'csv' = 'json'): unknown[] {
  const errorFormat = format === 'csv' ? 'CSV' : 'JSON';
  const encoder = new TextEncoder();
  if (encoder.encode(text).byteLength > inventoryImportMaxBytes) {
    throw new Error(`Use a ${errorFormat} file up to 250 KB.`);
  }
  if (format === 'csv') {
    const records = parseVehicleCsv(text.replace(/^\uFEFF/, ''));
    if (encoder.encode(JSON.stringify(records)).byteLength > inventoryImportMaxBytes) {
      throw new Error('The parsed records exceed 250 KB. Split them into smaller files.');
    }
    return records;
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

export function vehicleInventoryCsvTemplate(): string {
  const example: Record<string, string> = {
    inventory_id: 'replace-with-your-stock-id', category: 'cars', title: 'Replace with your vehicle title',
    description: 'Replace with your vehicle description', price_cents: '0', city: 'Your City',
    state: 'ST', zip: '00000', contact_email: '', year: '', make: '', model: '', mileage: '', condition: 'Used',
  };
  return Papa.unparse([vehicleHeaders, vehicleHeaders.map(key => example[key] ?? '')]);
}
