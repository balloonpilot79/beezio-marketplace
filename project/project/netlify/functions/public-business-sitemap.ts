import type { Handler } from '@netlify/functions';
import { isDirectoryCategory } from '../../shared/directoryPilot';
import { SEARCH_ORIGIN, escapeHtml } from '../../shared/searchMetadata';
import { townPath, townSeoStorage } from '../../shared/townSeo';

const catalogPath = 'business-seo-sitemap/manifest.json';
const versionPattern = /^[a-f0-9]{24}$/;
const idPattern = /^(?:node|way|relation)-[1-9][0-9]{0,19}$/;
const maxRecords = 50_000;
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const xmlns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
type Row = Record<string, unknown>;

function record(value: unknown): Row | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
}
function reply(statusCode: number, body: string, xml = false) {
  return { statusCode, body, headers: {
    'Content-Type': (xml ? 'application/xml' : 'text/plain') + '; charset=utf-8',
    'Cache-Control': statusCode === 200 ? 'public, max-age=300' : 'no-store',
  } };
}
export function createBusinessSitemapHandler(fetcher: typeof fetch = fetch): Handler {
async function storage(path: string, signal: AbortSignal): Promise<Row | null> {
  const res = await fetcher(townSeoStorage + path, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Sitemap source is temporarily unavailable');
  const value = record(await res.json());
  if (!value) throw new Error('Invalid sitemap source');
  return value;
}
async function readWindows<T, R>(keys: T[], read: (key: T) => Promise<R>): Promise<R[]> {
  const output: R[] = [];
  for (let i = 0; i < keys.length; i += 12) output.push(...await Promise.all(keys.slice(i, i + 12).map(read)));
  return output;
}
async function stateTowns(state: string, signal: AbortSignal, allowMissing = false) {
  const part = await storage('business-seo-sitemap-' + state + '/manifest.json', signal);
  if (!part && allowMissing) return {};
  const towns = record(part?.towns);
  if (part?.schema !== 2 || !towns) throw new Error('Invalid sitemap state');
  return towns;
}
const mapUrl = (market: string) => SEARCH_ORIGIN + '/business-sitemap.xml?town=' + market;

const handler: Handler = async event => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') return reply(405, 'Method not allowed');
  const market = event.queryStringParameters?.town;
  if (market !== undefined && (typeof market !== 'string' || !townPath(market))) return reply(404, 'Sitemap not found');
  const signal = AbortSignal.timeout(8000);
  try {
    if (market === undefined) {
      const catalog = await storage(catalogPath, signal);
      const states = record(catalog?.states);
      if (catalog?.schema !== 2 || !states) return reply(503, 'Business sitemap is not ready');
      const stateKeys = Object.entries(states).filter(([abbr, count]) =>
        /^[A-Z]{2}$/.test(abbr) && typeof count === 'number' && Number.isInteger(count) && count > 0).map(([abbr]) => abbr.toLowerCase());
      const stateTownPairs = await readWindows(stateKeys, async state => {
        const towns = await stateTowns(state, signal);
        return Object.entries(towns).filter(([slug, version]) => townPath(slug) && slug.endsWith('-' + state) &&
          typeof version === 'string' && versionPattern.test(version)).map(([slug]) => slug);
      });
      const ready = stateTownPairs.flat().sort();
      if (!ready.length || ready.length > maxRecords) return reply(503, 'Business sitemap is not ready');
      const list = ready.map(slug => '<sitemap><loc>' + escapeHtml(mapUrl(slug)) + '</loc></sitemap>').join('\n');
      return reply(200, event.httpMethod === 'HEAD' ? '' : XML + '<sitemapindex ' + xmlns + '>\n' + list + '\n</sitemapindex>', true);
    }
    const towns = await stateTowns(market.slice(-2), signal, true);
    const version = Object.hasOwn(towns, market) ? towns[market] : null;
    if (typeof version !== 'string' || !versionPattern.test(version)) return reply(404, 'Sitemap not found');
    const [pointer, index] = await Promise.all([
      storage(market + '/manifest.json', signal),
      storage(market + '/' + version + '/business-index.json', signal),
    ]);
    // Only currently published versions are eligible; never list stale or incomplete uploads.
    if (pointer?.schema_version !== 1 || pointer.version !== version || record(pointer.market)?.slug !== market ||
        index?.slug !== market || index.version !== version) return reply(503, 'Business sitemap is updating');
    const path = townPath(market);
    if (!path) return reply(404, 'Sitemap not found');
    let segments: Row[];
    if (index.schema === 1) {
      const listings = record(index.listings);
      if (!listings) return reply(503, 'Business sitemap is updating');
      segments = [listings];
    } else if (index.schema === 2 && typeof index.buckets === 'number' &&
               [2, 4, 8, 16, 32, 64, 128].includes(index.buckets)) {
      segments = await readWindows(Array.from({ length: index.buckets }, (_, i) => i), async bucket => {
        const item = await storage(market + '/' + version + '/business-index-' + bucket + '.json', signal);
        const listings = record(item?.listings);
        if (item?.schema !== 1 || item.slug !== market || item.version !== version || !listings) throw new Error('Invalid business index shard');
        return listings;
      });
    } else return reply(503, 'Business sitemap is updating');
    const published = [...new Set(segments.flatMap(segment => Object.entries(segment).filter(([id, value]) =>
      idPattern.test(id) && Array.isArray(value) && value.length === 3 && typeof value[0] === 'string' && isDirectoryCategory(value[0]) &&
      Number.isInteger(value[1]) && value[1] >= 1 && value[1] <= 1000 &&
      (value[2] === true || value[2] === 1)).map(([id]) => id)))];
    if (!published.length) return reply(404, 'Sitemap not found');
    if (published.length > maxRecords) return reply(503, 'Business sitemap must be split');
    const list = published.sort().map(id =>
      '<url><loc>' + escapeHtml(SEARCH_ORIGIN + path + '/' + id) + '</loc></url>').join('\n');
    return reply(200, event.httpMethod === 'HEAD' ? '' : XML + '<urlset ' + xmlns + '>\n' + list + '\n</urlset>', true);
  } catch {
    return reply(503, 'Business sitemap temporarily unavailable');
  }
};

return handler;
}
const handler:Handler=(event,context,callback)=>createBusinessSitemapHandler(fetch)(event,context,callback);
export { handler };
