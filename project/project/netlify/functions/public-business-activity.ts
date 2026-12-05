import type { Handler } from '@netlify/functions';
import { isNetlifyDirectoryPreviewUrl, missingDirectoryPreviewView } from '../../shared/directoryPreviewFallback';
import { eventFields, isActivityId, promotionFields } from '../../shared/publicBusinessActivity';
import { createClient } from '@supabase/supabase-js';
import { requireEnv } from './_lib/env';

const reply = (statusCode: number, payload: unknown) => ({
  statusCode,
  headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
});

export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed.' });
  const { kind, id } = event.queryStringParameters || {};
  if ((kind !== 'events' && kind !== 'deals') || !id || !isActivityId(id)) return reply(404, { error: 'Listing unavailable.' });

  try {
    const db = createClient(
      requireEnv('VITE_SUPABASE_URL', ['SUPABASE_URL']),
      requireEnv('VITE_SUPABASE_ANON_KEY', ['SUPABASE_ANON_KEY']),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const now = new Date().toISOString();
    // The API serves public listings only, including when requested by their owner.
    const read = (legacy = false) => {
      const query = kind === 'events'
        ? db.from('business_events').select(eventFields).eq('status', 'published')
        : db.from(legacy ? 'business_promotions' : 'public_directory_promotions').select(promotionFields)
          .in('placement', ['daily_deal', 'featured']).eq('cancelled', false).lte('starts_at', now);
      return query.eq('id', id).gt('ends_at', now).maybeSingle();
    };
    let result = await read();
    if (kind === 'deals' && missingDirectoryPreviewView(result.error) &&
      process.env.CONTEXT === 'deploy-preview' && isNetlifyDirectoryPreviewUrl(event.rawUrl)) {
      result = await read(true);
    }
    if (result.error) return reply(503, { error: 'Could not load this listing.' });
    return result.data ? reply(200, { activity: result.data }) : reply(404, { error: 'Listing unavailable.' });
  } catch {
    return reply(503, { error: 'Could not load this listing.' });
  }
};
