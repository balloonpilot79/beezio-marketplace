import type { Config } from '@netlify/functions';
import { createSupabaseAdmin } from './_lib/supabase';
import { retrySignupWelcomes } from './_lib/business-welcome';

export const config: Config = { schedule: '*/15 * * * *' };

export default async function handler() {
  try {
    const result = await retrySignupWelcomes(createSupabaseAdmin());
    if (result.attempted) console.info('[signup-welcome-retry]', result);
    return new Response(null, { status: 204 });
  } catch {
    console.error('[signup-welcome-retry] Could not process welcome queue');
    return new Response(null, { status: 500 });
  }
}
