import { createHmac } from 'node:crypto';
import type { Context } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { isActivityId } from '../../shared/publicBusinessActivity';
import { requireEnv } from './_lib/env';

export default async function listing(request: Request, context: Context) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!isActivityId(id)) return new Response(null, { status: 404 });
  const url = requireEnv('VITE_SUPABASE_URL', ['SUPABASE_URL']);
  const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
  if (request.method === 'GET') {
    const db = createClient(url, requireEnv('VITE_SUPABASE_ANON_KEY', ['SUPABASE_ANON_KEY']), clientOptions);
    const { data, error } = await db.rpc('classified_detail', { listing_id: id }).maybeSingle();
    if (error) return new Response(null, { status: 503 });
    return data ? Response.json(data, { headers: { 'Cache-Control': 'no-store' } }) : new Response(null, { status: 404 });
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (request.headers.get('origin') !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const event = new URL(request.url).searchParams.get('event') || '';
  if (!['view', 'share', 'contact', 'external', 'test_drive'].includes(event)) return new Response(null, { status: 400 });
  if (!context.ip) return new Response(null, { status: 204 });
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY', ['SUPABASE_SERVICE_KEY']);
  const db = createClient(url, serviceKey, clientOptions);
  const visitor = createHmac('sha256', serviceKey).update([context.ip, new Date().toISOString().slice(0, 10)].join(':')).digest('hex');
  const geo = context.geo;
  const { error } = await db.rpc('classified_track', {
    listing_id: id, event_name: event, visitor_key: visitor, region_code: geo?.country?.code === 'US' ? geo.subdivision?.code || '' : '',
  });
  return new Response(null, { status: error ? 503 : 204 });
}
