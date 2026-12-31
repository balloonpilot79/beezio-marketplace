import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentNationalCoupons, mountDaytona } from './daytonaMarket.js';
import { townDirectDeals } from '../../shared/townDirectDeals.ts';
import { nationalOfferKind } from '../../shared/legacyNationalCoupons.js';
import { couponPlacement } from '../../shared/couponPlacement';

// Capture mounted HTML without browser/network side effects. Keep the actual
// nonempty offer catalog and the actual imperative renderer; this is not a
// model-only test. Browser smoke remains required on the release preview.
type LookupNode = { innerHTML: string; textContent: string; hidden: boolean; dataset: Record<string,string>; classList: { toggle: ReturnType<typeof vi.fn> }; toggleAttribute: ReturnType<typeof vi.fn>; setAttribute: ReturnType<typeof vi.fn>; addEventListener: ReturnType<typeof vi.fn>; replaceChildren: ReturnType<typeof vi.fn>; append: ReturnType<typeof vi.fn>; querySelectorAll: () => unknown[]; querySelector: (selector:string) => LookupNode | null };
function makeNode(): LookupNode {
  return {
    innerHTML: '', textContent: '', hidden: false, dataset: {} as Record<string,string>,
    classList: { toggle: vi.fn() }, toggleAttribute: vi.fn(), setAttribute: vi.fn(),
    addEventListener: vi.fn(), replaceChildren: vi.fn(), append: vi.fn(),
    querySelectorAll: () => [], querySelector: (_selector:string) => null,
  };
}
function mountTown(city:string, slug:string, state:string, now:number) {
  vi.stubGlobal('location', { search: '?ref=regression123', hash: '' });
  vi.stubGlobal('navigator', {});
  const feed = makeNode(), heading = makeNode(), savings = makeNode(), search = makeNode();
  const dialog = makeNode(), control = makeNode();
  dialog.querySelector = () => control;
  const root = makeNode();
  const attractionSection = makeNode();
  const attractions = Object.assign(makeNode(), { closest: () => attractionSection });
  const elements: Record<string, ReturnType<typeof makeNode>> = {
    '[data-feed-content]': feed, '[data-feed-title]': heading, '[data-town-savings]': savings,
    '[data-town-search]': search, '.share-dialog': dialog,
    '[data-attraction-coupon-cards]': attractions,
  };
  const shadow = {
    ...root, querySelector: (selector:string) => elements[selector] || null, getElementById: () => null,
  };
  mountDaytona({ shadowRoot: shadow } as unknown as HTMLElement, {
    town: slug, identity: { city, state, zip: '' }, now, assetBase: '/daytona-market/',
  });
  return { html: shadow.innerHTML + feed.innerHTML, feed: feed.innerHTML, attractions: attractions.innerHTML, localCount: savings.dataset.localCount };
}

describe('town page with active offers', () => {
  const now = Date.parse('2026-12-31T15:15:00Z');
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the exact legacy national code kind', () => {
    expect(nationalOfferKind).toBe('Fast food');
    expect(currentNationalCoupons(now).length).toBeGreaterThan(0);
    expect(currentNationalCoupons(now).every(row => (row as { kind?: string }).kind === nationalOfferKind)).toBe(true);
  });
  it('mounts Ottumwa with real active local daily cards and scoped links', () => {
    const actual = townDirectDeals('IA','ottumwa',now)?.deals.find(row => couponPlacement(row.kind) === 'daily' && row.kind !== nationalOfferKind && row.photo?.url);
    expect(actual, 'an existing photo-backed daily coupon must exercise renderFeed').toBeDefined();
    const page = mountTown('Ottumwa','ottumwa','IA',now);
    expect(page.feed).toContain('Daily Deals');
    expect(page.feed).toContain('data-feed-photo-id="' + actual!.id + '"');
    expect(page.feed).toContain('/directory/ia/ottumwa/deals');
    expect(page.feed).toContain('href="https://beezio.co' + actual!.sharePath + '?ref=regression123">Terms &amp; details');
    expect(page.feed).toContain(actual!.url.replaceAll('&','&amp;'));
    expect(page.feed).not.toContain('href="javascript:');
    expect(Number(page.localCount)).toBeGreaterThan(0);
  });
  it('mounts the real Blank Park Zoo regional offer with source and license below the image in DOM order', () => {
    const page = mountTown('Ottumwa','ottumwa','IA',now);
    const card = page.attractions.match(/<article[^>]+data-feed-photo-id="des-moines-blank-park-zoo-kidfind"[^>]*>[\s\S]*?<\/article>/)?.[0] || '';
    expect(card).toContain('/deal-art/verified-local/blank-park-animal.webp');
    expect(card).toContain('Carl Wycoff');
    expect(card).toContain('https://creativecommons.org/licenses/by/2.0/');
    expect(card.indexOf('/deal-art/verified-local/blank-park-animal.webp')).toBeLessThan(card.indexOf('<figcaption>'));
  });
  it('does not portray a regional attraction freshness deadline as the merchant expiration', () => {
    const page=mountTown('Ottumwa','ottumwa','IA',now);
    const card=page.attractions.match(/<article[^>]+data-feed-photo-id="altoona-adventureland-season-pass-2027"[^>]*>[\s\S]*?<\/article>/)?.[0] || '';
    expect(card).toContain('Holiday sale; check current pass price');
    expect(card).toContain('Recheck by Jan');
    expect(card).not.toContain('Ends Jan');
  });
  it('links exact filtered directory categories from the town highlights header', () => {
    const page = mountTown('Ottumwa','ottumwa','IA',now);
    expect(page.html).toContain('/directory/ia/ottumwa?view=directory&amp;category=retail&amp;ref=regression123#businesses');
    expect(page.html).toContain('/directory/ia/ottumwa?view=directory&amp;category=restaurants&amp;ref=regression123#businesses');
  });
  it('mounts a different Iowa town without leaking Ottumwa deal links or Christian’s listing', () => {
    const page = mountTown('Pella','pella','IA',now);
    expect(page.feed).toContain('Daily Deals');
    expect(page.feed).toContain('/directory/ia/pella/deals');
    expect(page.feed).not.toContain('/directory/ia/ottumwa/deals');
    expect(page.html).not.toContain('/store/christiansicecream');
  });
});
