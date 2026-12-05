import type { Handler } from '@netlify/functions';
import { isDirectoryMarket } from '../../shared/directoryPilot';

type TownManifest = {
  schema_version?: number;
  market?: { slug?: string };
  town_page?: { html?: string; expired_html?: string };
  town_events?: { expires_at?: string };
};

const security = {
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'unsafe-inline'; img-src https:; form-action 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Netlify-Vary': 'query=ref|slug',
};

function plain(statusCode: number, body: string, method: string) {
  return {
    statusCode,
    headers: { ...security, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    body: method === 'HEAD' ? '' : body,
  };
}

export const handler: Handler = async event => {
  const { httpMethod: method } = event;
  if (method !== 'GET' && method !== 'HEAD') return plain(405, 'Method not allowed', method);
  const pathSlug = /^\/towns\/([^/]+)\/?$/.exec(event.path)?.[1];
  const slug = pathSlug || (event.path === '/.netlify/functions/public-town' ? event.queryStringParameters?.slug : undefined);
  if (!slug || !isDirectoryMarket(slug)) return plain(404, 'Town guide not found', method);

  try {
    const configured = process.env.DIRECTORY_SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const target = new URL(configured);
    if (target.protocol !== 'https:' || target.username || target.password) throw new Error('Invalid public Storage origin');
    const url = new URL(`/storage/v1/object/public/directory-public/v1/${slug}/manifest.json`, target);
    const result = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' } });
    if (result.status === 404) return plain(404, 'Town guide not found', method);
    if (result.status === 400 && String((await result.json().catch(() => null))?.statusCode) === '404') {
      return plain(404, 'Town guide not found', method);
    }
    if (!result.ok || Number(result.headers.get('content-length')) > 1_000_000) throw new Error('Could not read public Storage');
    const snapshot = await result.json() as TownManifest;
    if (snapshot.schema_version !== 1 || snapshot.market?.slug !== slug || !snapshot.town_page) {
      return plain(404, 'Town guide not found', method);
    }
    const expires = Date.parse(snapshot.town_events?.expires_at || '');
    const untilExpiry = Math.floor((expires - Date.now()) / 1000);
    const active = untilExpiry >= 1 && typeof snapshot.town_page.html === 'string';
    let page = active ? snapshot.town_page.html : snapshot.town_page.expired_html;
    if (typeof page !== 'string' || !page.startsWith('<!doctype html>') || page.length > 120_000) {
      throw new Error('Invalid static town page');
    }
    const ref = event.queryStringParameters?.ref;
    const refIsSafe = typeof ref === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(ref);
    if (refIsSafe) {
      // Only forward recruitment codes on the town's known promoter links.
      for (const [path, fragment] of [['/promote', ''], ['/promote', '#share'], ['/promoters', '#local-referrals']]) {
        const link = `href="${path}?town=${slug}`;
        page = page.replaceAll(`${link}${fragment}"`, `${link}&amp;ref=${ref}${fragment}"`);
      }
    }
    return {
      statusCode: 200,
      headers: {
        ...security,
        'Content-Type': 'text/html; charset=utf-8',
        // Never ask a browser or intermediary to keep an active page past the event feed's expiry.
        'Cache-Control': refIsSafe ? 'private, no-store' : `public, max-age=${active ? Math.min(60, untilExpiry) : 60}, must-revalidate`,
      },
      body: method === 'HEAD' ? '' : page,
    };
  } catch {
    return plain(503, 'Town guide temporarily unavailable', method);
  }
};
