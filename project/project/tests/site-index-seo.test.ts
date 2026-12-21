import { afterEach, describe, expect, it, vi } from 'vitest';
import siteIndexEdge from '../netlify/edge-functions/site-index-search';
import { siteIndexSearchData } from '../shared/siteIndexSeo';

const manifest = { schema: 1, processed: {
  'ottumwa-ia': 1, 'daytona-beach-fl': 1, 'miami-fl': 1, 'thin-fl': 0,
  'oxford-nc': 1, 'granville-county-nc': 1, 'fake-xx': 1, '../bad-fl': 1,
}};
const origin = 'https://beezio.co';
const next = async () => new Response('<html><head><title>Beezio</title></head><body><div id="root"></div></body></html>', {headers:{'Content-Type':'text/html'}});
afterEach(() => vi.unstubAllGlobals());
describe('crawlable site index', () => {
  it('provides state links from the root and omits empty and invalid states', () => {
    const page = siteIndexSearchData(manifest, '')!;
    expect(page.canonical).toBe(origin + '/site-index');
    expect(page.content).toContain('href="/site-index?state=IA">Iowa');
    expect(page.content).toContain('href="/site-index?state=FL">Florida');
    expect(page.content).not.toContain('state=XX');
  });
  it('returns real state town links without empty towns and redirects', () => {
    const fl = siteIndexSearchData(manifest, 'FL', {schema:1,state:'FL',towns:[['daytona-beach','Daytona Beach'],['miami','Miami']]})!;
    expect(fl.canonical).toBe(origin + '/site-index?state=FL');
    expect(fl.content).toContain('href="/directory/fl/daytona-beach">Daytona Beach, FL');
    expect(fl.content).not.toContain('/directory/fl/thin');
    const nc = siteIndexSearchData(manifest,'NC')!;
    expect(nc.content).toContain('/directory/nc/granville-county');
    expect(nc.content).not.toContain('/directory/nc/oxford');
    expect(siteIndexSearchData(manifest,'TX')!.canonical).toBe(origin + '/site-index');
  });
  it('serves actual HTML links, with canonical state but not tracking parameters', async () => {
    vi.stubGlobal('fetch',vi.fn(async (url: string) => Response.json(url.includes('site-index-state-ia') ? {schema:1,state:'IA',towns:[['ottumwa','Ottumwa']]} : manifest)));
    const response = await siteIndexEdge(new Request(origin + '/site-index?state=ia&ref=test'), {next});
    expect(response!.status).toBe(200);
    const html = await response!.text();
    expect(html).toContain('href="https://beezio.co/site-index?state=IA"');
    expect(html).toContain('href="/directory/ia/ottumwa">Ottumwa, IA');
    expect(html).not.toContain('ref=test');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('preserves the regular page on storage outage instead of making false index pages', async () => {
    vi.stubGlobal('fetch',vi.fn(async () => new Response('error',{status:503})));
    const response = await siteIndexEdge(new Request(origin + '/site-index?state=FL'),{next});
    expect(response!.status).toBe(200);
    expect(await response!.text()).not.toContain('Florida');
  });
});
