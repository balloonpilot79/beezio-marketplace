import { describe, expect, it, vi } from 'vitest';
import edge from '../netlify/edge-functions/town-search';
import { townIndividualDealSitemapUrls } from './townDirectDeals';
import { townReviewedEventSitemapUrls } from './townReviewedEvents';

const host = 'https://beezio.co';
const next = async () => new Response('<html><head><title>Beezio</title></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>', { headers: { 'content-type': 'text/html' } });

describe('shareable town content', () => {
  it.each([
    ['/directory/fl/orlando/deals/orlando-cold-stone-2027','10% off your purchase','8145 International Dr','www.internationaldriveorlando.com/hot-deals-orlando/'],
    ['/directory/fl/orlando/events/baldwin-park-merry-movie','Merry Movie Night','4980 New Broad St','www.orlando.gov/Events/Baldwin-Park-Community-Market-Merry-Movie-Night'],
    ['/directory/fl/daytona-beach/events/one-daytona-mixtape','The Mixtape Kids','Victory Circle','www.onedaytona.com/events-calendar/'],
  ])('exposes %s in the raw HTML, with clean canonical and exact source', async (path, title, location, source) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T12:00:00Z'));
    try {
      const url = host + path;
      const result = await edge(new Request(url + '?ref=example'), { next });
      const html = await result?.text();
      expect(result?.status).toBe(200);
      expect(html).toContain('href="' + url + '"');
      expect(html).toContain('content="index,follow"');
      expect(html).toContain(title);
      expect(html).toContain(location);
      expect(html).toContain(source);
      expect([...townIndividualDealSitemapUrls(), ...townReviewedEventSitemapUrls()]).toContain(url);
    } finally { vi.useRealTimers(); }
  });

  it.each([
    '/directory/fl/daytona-beach/deals/crabby-holiday-voucher',
    '/directory/fl/orlando/events/baldwin-park-merry-movie',
    '/directory/ia/ottumwa/events/baldwin-park-merry-movie',
  ])('returns 404 and noindex for expired or wrong-town content at %s', async path => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T12:00:00Z'));
    try {
      const url = host + path;
      const result = await edge(new Request(url), { next });
      expect(result?.status).toBe(404);
      expect(result?.headers.get('x-robots-tag')).toBe('noindex, follow');
      const html = await result?.text();
      expect(html).not.toContain('Merry Movie Night');
      expect([...townIndividualDealSitemapUrls(), ...townReviewedEventSitemapUrls()]).not.toContain(url);
    } finally { vi.useRealTimers(); }
  });
});
