import { ClaimError, resolvePublicDirectoryListing } from '../../../shared/publicDirectoryListing';
import { requireEnv } from './env';

export { ClaimError, text } from '../../../shared/publicDirectoryListing';

export const claimSelect = 'id,status,requested_plan,created_at,business:directory_crm_businesses(source_id,market,listing,owner_profile_id)';

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

async function readSnapshot(url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (response.ok) return await response.json();
  } catch { /* storage timeouts are temporary, not internal errors */ }
  throw new ClaimError(503, 'The directory is temporarily unavailable. Try again.');
}

export async function resolveClaimListing(input: Record<string, unknown>) {
  const base = requireEnv('SUPABASE_URL', ['VITE_SUPABASE_URL']).replace(/\/$/, '');
  return resolvePublicDirectoryListing(input, base + '/storage/v1/object/public/directory-public/v1/', readSnapshot);
}
