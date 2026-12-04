import { directoryCategories, isDirectoryCategory, isDirectoryMarket } from '../../../shared/directoryPilot';
import { isMapListingId } from '../../../shared/directoryClaim';
import { readBusinessDirectoryListing } from '../../../shared/businessDirectoryListing';
import { requireEnv } from './env';

export class ClaimError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const claimSelect = 'id,status,requested_plan,created_at,business:directory_crm_businesses(source_id,market,listing,owner_profile_id)';

export function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

async function readSnapshot(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new ClaimError(503, 'The directory is temporarily unavailable. Try again.');
  return response.json();
}

export async function resolveClaimListing(input: Record<string, unknown>) {
  const { market, category, listing } = input;
  const page = Number(input.page);
  if (typeof market !== 'string' || !isDirectoryMarket(market) || typeof category !== 'string' ||
      !isDirectoryCategory(category) || !isMapListingId(listing) || !Number.isSafeInteger(page) || page < 1 || page > 1000) {
    throw new ClaimError(400, 'Open a published listing to start your claim.');
  }
  const base = requireEnv('SUPABASE_URL', ['VITE_SUPABASE_URL']).replace(/\/$/, '');
  const root = `${base}/storage/v1/object/public/directory-public/v1/${market}/`;
  const manifest = await readSnapshot(root + 'manifest.json');
  const version = manifest?.version;
  const expected = `${version}/${category}/${page}.json`;
  if (manifest?.schema_version !== 1 || manifest?.market?.slug !== market ||
      typeof version !== 'string' || !/^[0-9a-f]{24}$/.test(version) ||
      manifest.categories?.[category]?.pages?.[page - 1] !== expected) {
    throw new ClaimError(404, 'This listing has moved. Open it again from the current town directory.');
  }
  const records = await readSnapshot(root + expected);
  const record = Array.isArray(records) ? records.find(item => item?.id === listing) : undefined;
  const name = text(record?.name, 160);
  if (!name) throw new ClaimError(404, 'This listing has moved. Open it again from the current town directory.');

  const city = text(manifest.market.name, 160);
  const state = text(manifest.market.state, 2);
  if (!city || !/^[A-Z]{2}$/.test(state) || !market.endsWith('-' + state.toLowerCase())) {
    throw new ClaimError(404, 'This market is unavailable.');
  }
  const address = text(record.address?.line1, 200);
  const phone = text(record.phone, 40).replace(/\D/g, '');
  const directory = readBusinessDirectoryListing({
    enabled: true, city, state, category: directoryCategories[category],
    publicAddress: address, zip: text(record.address?.postal_code, 5),
    phone: /^1?\d{10}$/.test(phone) ? phone : '', website: record.website,
  });
  return { sourceId: listing, market, snapshot: { name, address, city, state, directory, version, category } };
}
