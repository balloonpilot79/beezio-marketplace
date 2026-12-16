import { describe, expect, it, vi } from 'vitest';
import edge from '../netlify/edge-functions/town-search';
import { townDirectDeals, townDirectDealSitemapUrls } from './townDirectDeals';

const time = Date.parse('2026-12-16T18:00:00Z');
const html = '<html><head><title>Beezio</title></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>';
const next = () => Promise.resolve(new Response(html, { headers: { 'content-type': 'text/html', etag: 'shell' } }));

describe('crawlable town Direct Deals', () => {
  it.each([
    ['fl', 'daytona-beach', 'Three-course pier dinner', 'Cannot combine with other offers', 'sunglow-pier.webp'],
    ['tn', 'pigeon-forge', '$2 off tickets online', 'merchant’s form', 'wonderworks.webp'],
  ])('serves %s/%s real offer, terms, credited photo and canonical in first HTML', async (state, city, offer, terms, image) => {
    vi.useFakeTimers();
    vi.setSystemTime(time);
    try {
      const path = '/directory/' + state + '/' + city + '/deals';
      const result = await edge(new Request('https://beezio.co' + path + '?ref=kept&tag=food'), { next });
      const body = await result?.text();
      expect(result?.status).toBe(200);
      expect(result?.headers.has('etag')).toBe(false);
      expect(body).toContain('href="https://beezio.co' + path + '"');
      expect(body).toContain('content="index,follow"');
      expect(body).toContain(offer);
      expect(body).toContain(terms);
      expect(body).toContain(image);
      expect(body).toContain('Photo:');
      expect(body).toContain('/app.js');
      expect(townDirectDealSitemapUrls(time)).toContain('https://beezio.co' + path);
    } finally { vi.useRealTimers(); }
  });

  it('never indexes empty/expired towns, or intercepts old links and directory claim paths', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(time);
    try {
      const path = '/directory/fl/unlisted-town/deals';
      const response = await edge(new Request('https://beezio.co' + path), { next });
      expect(response?.headers.get('x-robots-tag')).toBe('noindex, follow');
      expect(await response?.text()).toContain('content="noindex,follow"');
      expect(townDirectDealSitemapUrls(time)).not.toContain('https://beezio.co' + path);
      expect(townDirectDeals('FL', 'daytona-beach', Date.parse('2026-12-27T00:00:00Z'))?.deals.some(d => d.id === 'crabby-holiday-voucher')).toBe(false);
      expect(townDirectDealSitemapUrls(Date.parse('2027-01-17T00:00:00Z'))).not.toContain('https://beezio.co/directory/tn/pigeon-forge/deals');
      expect(await edge(new Request('https://beezio.co/deals?city=Daytona+Beach&state=FL&tag=restaurants'), { next })).toBeUndefined();
      expect(await edge(new Request('https://beezio.co/directory/fl/daytona-beach/claim-this-store'), { next })).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });
});
