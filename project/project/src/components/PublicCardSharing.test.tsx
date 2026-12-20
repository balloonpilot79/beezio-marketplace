import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import FeaturedBusinessCards from './FeaturedBusinessCards';
import BusinessActivityCards from './BusinessActivityCards';
import { ClassifiedCard } from './ClassifiedListingCards';
import HomeProductCard from './HomeProductCard';
import type { PublicActivity } from '../../shared/publicBusinessActivity';

afterEach(()=>vi.useRealTimers());
it('keeps the item link and the share control separate on public cards', () => {
  vi.useFakeTimers({toFake:['Date']});
  vi.setSystemTime(new Date('2026-12-20T15:00:00Z'));
  const event = { id: 'party', title: 'Jingle Bell Bash', owner_user_id: 'shop',
    starts_at: '2026-12-18T23:30:00Z', ends_at: '2026-12-19T01:30:00Z', city: 'Ottumwa', state: 'IA' } as PublicActivity;
  const html = renderToStaticMarkup(<StaticRouter location="/home">
    <FeaturedBusinessCards compactSingle entries={[{ id: 'shop', path: '/store/christians', name: 'Christian’s Ice Cream' }]} />
    <BusinessActivityCards rows={[event]} events home horizontal />
    <ClassifiedCard item={{ id: 'a-car', title: 'Used car', kind: 'vehicle', category: 'suv',
      details: {}, featured_paid: false, featured_until: null, price_cents: 90000, photos: [],
      city: 'Ottumwa', state: 'IA', business_name: 'Dealer', availability: 'available' }} />
    <HomeProductCard id="a-product" title="Local mug" href="/product/a-product" image={null}
      price="$10" seller="Local maker" available />
  </StaticRouter>);
  expect(html).toContain('aria-label="Share &amp; enter to win $25: Christian’s Ice Cream"');
  expect(html.match(/class="town-giveaway-button business-giveaway-share"/g)).toHaveLength(1);
  for (const title of ['Jingle Bell Bash', 'Used car', 'Local mug']) {
    expect(html).toContain('aria-label="Share ' + title + '"');
  }
  for (const anchor of html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)) {
    expect(anchor[0]).not.toContain('<button');
  }
});
