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
function mountTown(city:string, slug:string, state:string, now:number, campaignMarkers=false, reviewOrigin?:string) {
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
    town: slug, identity: { city, state, zip: '' }, now, assetBase: '/daytona-market/', campaignMarkers, reviewOrigin,
  });
  return { html: shadow.innerHTML + feed.innerHTML, feed: feed.innerHTML, attractions: attractions.innerHTML, localCount: savings.dataset.localCount,
    publishDeals: (rows:unknown[]) => {
      const handler=shadow.addEventListener.mock.calls.find(([name])=>name==='beezio:published-town-deals')?.[1];
      handler({detail:rows}); return feed.innerHTML;
    },
  };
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
    const actual = townDirectDeals('IA','ottumwa',now)?.deals.find(row => couponPlacement(row.kind) === 'daily' && row.kind !== nationalOfferKind);
    expect(actual, 'an actual daily coupon must exercise renderFeed').toBeDefined();
    const page = mountTown('Ottumwa','ottumwa','IA',now);
    expect(page.feed).toContain('Daily Deals');
    expect(page.feed).toContain('More official offers');
    expect(page.html).toContain('/daytona-market/ottumwa.webp');
    expect(page.html).toContain('class="main-street-wordmark">beezio');
    expect(page.feed).not.toContain('data-feed-photo-id="' + actual!.id + '"');
    expect(actual!.photo).toBeFalsy();
    expect(page.feed).not.toContain('/deal-art/real-chain/subway');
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
    expect(card.indexOf('/deal-art/verified-local/blank-park-animal.webp')).toBeLessThan(card.indexOf('<figcaption class="bz-image-credit">'));
    expect(card).toContain('<summary>Image credit</summary>');
    expect(card).toContain('<div class="bz-credit-full">');
  });
  it('keeps a wrong-location image out of the shadow-root promo feed but retains the official attraction link', () => {
    const page=mountTown('Ottumwa','ottumwa','IA',Date.parse('2027-01-01T15:00:00Z'));
    expect(page.attractions).toContain('data-attraction-source="west-des-moines-topgolf-daly-2027"');
    expect(page.attractions).toContain('https://topgolf.com/us/des-moines/');
    expect(page.attractions).not.toContain('topgolf-vegas.webp');
    expect(page.attractions).not.toContain('data-feed-photo-id="west-des-moines-topgolf-daly-2027"');
    expect(page.attractions).toContain('More verified attraction offers');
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
  it('keeps review navigation on the exact preview host, without rewriting merchant or canonical share URLs', () => {
    const actual=townDirectDeals('IA','ottumwa',now)?.deals.find(row=>couponPlacement(row.kind)==='daily'&&row.kind!==nationalOfferKind)!;
    const base='https://review.beezio-coupon-review.pages.dev';
    const page=mountTown('Ottumwa','ottumwa','IA',now,false,base);
    expect(page.html).toContain('href="'+base+'/signup?intent=sell');
    expect(page.feed).toContain('href="'+base+actual.sharePath+'?ref=regression123">Terms &amp; details');
    expect(page.feed).toContain(actual.url.replaceAll('&','&amp;'));
    expect(page.feed).toContain('data-share="https://beezio.co'+actual.sharePath+'"');
    const invalid=mountTown('Ottumwa','ottumwa','IA',now,false,'https://review.beezio-coupon-review.pages.dev.evil.test');
    expect(invalid.html).toContain('href="https://beezio.co/signup?intent=sell');
    expect(invalid.html).not.toContain('pages.dev.evil.test');
  });
  it('mounts a different Iowa town without leaking Ottumwa deal links or Christian’s listing', () => {
    const page = mountTown('Pella','pella','IA',now);
    expect(page.feed).toContain('Daily Deals');
    expect(page.feed).toContain('/directory/ia/pella/deals');
    expect(page.feed).not.toContain('/directory/ia/ottumwa/deals');
    expect(page.html).not.toContain('/store/christiansicecream');
  });
});

describe('native campaign marker in the actual shopper shadow renderer',()=>{
  const now=Date.parse('2026-12-31T15:15:00Z');
  const id='00000000-0000-4000-8000-000000000101';
  const fixture={
    id:'beezio-'+id,merchant:'Isolated test business',offer:'Isolated test deal',kind:'On Beezio',
    theme:'gold',sub:'Ottumwa · On Beezio',terms:'Synthetic fixture',url:'https://beezio.co/deals/'+id,
    image:'/deal-art/verified-local/blank-park-animal.webp',
    endsAt:'2026-12-31T23:59:00Z',native:true,measurementPromotionId:id,
  };
  afterEach(()=>vi.unstubAllGlobals());
  it('marks only the trusted active native campaign and its two destination anchors; never the share button or other deals',()=>{
    const page=mountTown('Ottumwa','ottumwa','IA',now,true);
    expect(page.feed).not.toContain('data-campaign-id');
    const backup={...fixture,id:'beezio-00000000-0000-4000-8000-000000000102',url:'https://beezio.co/deals/00000000-0000-4000-8000-000000000102',measurementPromotionId:undefined};
    const html=page.publishDeals([fixture,backup]);
    const cards=[...html.matchAll(/<article[^>]*>[\s\S]*?<\/article>/g)].map(match=>match[0]);
    const measured=cards.filter(card=>card.includes('data-campaign-id='));
    expect(measured).toHaveLength(1);
    expect(measured[0]).toContain('data-campaign-id="'+id+'"');
    expect(measured[0].match(/<a[^>]+data-campaign-action/g)).toHaveLength(2);
    expect(measured[0].match(/<button[^>]+data-campaign-action/g)).toBeNull();
    expect(cards.some(card=>card.includes(backup.id)&&!card.includes('data-campaign-id'))).toBe(true);
  });
  it('default-off shopper never exposes measurement markers even for native deal',()=>{
    const page=mountTown('Ottumwa','ottumwa','IA',now);
    expect(page.publishDeals([fixture])).not.toContain('data-campaign-id');
    expect(page.publishDeals([fixture])).not.toContain('data-campaign-action');
  });
});
