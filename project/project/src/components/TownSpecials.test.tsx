import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TownSpecials } from './TownSpecials';
import { findTownSpecial, selectTownSpecials, townSpecialPath } from '../utils/townSpecials';

const area = { city: 'Daytona Beach', state: 'FL' };
const now = Date.parse('2026-12-06T12:00:00-05:00');
const base = {
  id: 'lunch',
  ...area,
  title: 'Lunch special',
  merchant: 'A Daytona shop',
  description: 'Show the offer before checkout.',
  priceLabel: '$8',
  startsAt: '2026-12-06T11:00:00-05:00',
  endsAt: '2026-12-06T14:00:00-05:00',
  timezone: 'America/New_York',
  sourceUrl: 'https://example.com/promotions',
  verifiedAt: '2026-12-06T09:00:00-05:00',
};
const select = (...offers: (typeof base & { audience?: 'resident-only'; availabilityLabel?: string })[]) =>
  selectTownSpecials({ version: 1, offers }, area, now);

describe('town specials', () => {
  it('keeps exact city and state, correct day and real source, allowing city case/space variations', () => {
    const active = select({ ...base, city: ' DAYTONA   BEACH ' },
      { ...base, id: 'wrong-city', city: 'Daytona Beach Shores' },
      { ...base, id: 'wrong-state', state: 'GA' },
      { ...base, id: 'expired', endsAt: '2026-12-06T12:00:00-05:00' },
      { ...base, id: 'unverified', verifiedAt: '2026-12-06T13:00:00-05:00' },
      { ...base, id: 'no-zone', endsAt: '2026-12-06T14:00:00' },
      { ...base, id: 'no-url', sourceUrl: 'javascript:alert(0)' }).active;
    expect(active.map(offer => offer.id)).toEqual(['lunch']);
    expect(selectTownSpecials({ version: 5, offers: [base] }, area, now).active).toEqual([]);
  });

  it('puts visitor-friendly offers first and labels resident-only terms', () => {
    const specials = select({ ...base, id: 'residents', title: 'Florida resident ticket', audience: 'resident-only',
      endsAt: '2026-12-06T13:00:00-05:00', availabilityLabel: 'Show Florida ID.' }, base);
    expect(specials.active.map(offer => offer.id)).toEqual(['lunch', 'residents']);
    const html = renderToStaticMarkup(<TownSpecials {...area} specials={specials} />);
    expect(html).toContain('Resident eligibility required');
    expect(html).toContain('Today’s Daytona Beach Specials');
    expect(html).toContain('https://example.com/promotions');
    expect(html).toContain('Show Florida ID.');
    expect(html).toContain('aria-label="Share Lunch special"');
    expect(html).toContain('aria-label="Share Florida resident ticket"');
    expect(html).toContain('1:00 PM'); // Expiration remains visible alongside the eligibility label.
  });

  it('only shows the next opportunity when there is no live offer, and keeps the rest empty', () => {
    const noon = renderToStaticMarkup(<TownSpecials {...area} specials={select()} />);
    expect(noon).toBe('');
    const specials = select({ ...base, id: 'next', startsAt: '2026-12-06T13:00:00-05:00' },
      { ...base, id: 'later', startsAt: '2026-12-06T13:30:00-05:00' });
    expect(specials.next?.id).toBe('next');
    const html = renderToStaticMarkup(<TownSpecials {...area} specials={specials} />);
    expect(html).toContain('Next special in Daytona Beach');
    expect(html).toContain('1:00 PM');
    expect(html).toContain('aria-label="Share Lunch special"');
    const withNative = renderToStaticMarkup(<TownSpecials {...area} specials={specials} native={<p>Beezio lunch offer</p>} />);
    expect(withNative).toContain('Beezio lunch offer');
    expect(withNative).not.toContain('https://example.com/promotions');
  });
  it('renders the same compact and shareable town deal card without placeholder content', () => {
    const specials = select(base);
    const html = renderToStaticMarkup(<TownSpecials {...area} specials={specials} home />);
    expect(html).toContain('Local Deals &amp; Specials');
    expect(html).toContain('discovery-special');
    expect(html).toContain('aria-label="Share Lunch special"');
  });
  it('opens the exact shared offer, even if it is not on the highlights shelf', () => {
    const target = { ...base, id: 'later', startsAt: '2026-12-06T13:30:00-05:00' };
    const feed = { version: 1, offers: [base, target] };
    const url = new URL(townSpecialPath(target.id, area), 'https://beezio.co');
    const sharedArea = { city: url.searchParams.get('city')!, state: url.searchParams.get('state')! };
    expect(url.pathname).toBe('/deals/local/later');
    expect(findTownSpecial(feed, sharedArea, 'later', now)?.id).toBe('later');
    expect(findTownSpecial(feed, { ...area, state: 'GA' }, 'later', now)).toBeUndefined();
    expect(findTownSpecial(feed, sharedArea, 'later', Date.parse(base.endsAt))).toBeUndefined();
  });
});
