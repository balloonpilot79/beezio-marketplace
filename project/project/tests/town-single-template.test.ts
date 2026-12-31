import { MAIN_STREET_HEADLINE, MAIN_STREET_TAGLINE } from '../shared/mainStreetBrand';
import landingPages from '../shared/publicLandingPages.json';
import { describe, expect, it } from 'vitest';
import { townHomeModel } from '../src/components/daytonaMarket.js';
import { readFileSync } from 'node:fs';
const now = Date.parse('2026-12-18T14:00:00Z');
describe('one Daytona town standard',()=>{
 it('uses the correct municipality even if there is no editorial config',()=>{
  const m=townHomeModel('homestead',{city:'Homestead',state:'FL'},now);
  expect(m.city).toBe('Homestead');expect(m.state).toBe('FL');expect(m.key).toBe('homestead');
  expect(m.upcoming.some(x=>/Daytona|Halifax/.test(x.place))).toBe(false);expect(m.townBusinesses.some(x=>/Daytona/.test(x.where))).toBe(false);
  const same=townHomeModel('knoxville',{city:'Knoxville',state:'TN'},now);
  expect(same.cfg.state).toBe('TN');expect(same.visitor?.photo).toBe('sunsphere');expect(same.localDeals.some(x=>x.merchant==='Sunsphere')).toBe(false);
  const other=townHomeModel('orlando',{city:'Orlando',state:'OK'},now);
  expect(other.cfg.photo).toBeNull();expect(other.localDeals).toEqual([]);expect(other.upcoming).toEqual([]);
 });
 it('preserves the verified Pigeon Forge visitor offer and local lodging inputs',()=>{
  const m=townHomeModel('pigeon-forge',{city:'Pigeon Forge',state:'TN'},now);
  expect(m.visitor?.photo).toBe('wonderworks');
  expect(m.localDeals.find(d=>d.id==='visitor-wonderworks')?.photo?.url).toBe('/tourism/wonderworks.webp');
  expect(m.localDeals.find(d=>d.id==='visitor-wonderworks')?.url).toContain('wonderworksonline.com');
 });
 it('reserves automatic coupons for corporate brands while keeping town events',()=>{
  const d=townHomeModel('daytona-beach',{city:'Daytona Beach',state:'FL'},now);
  expect(d.localDeals.some(x=>x.id==='mcks-burger')).toBe(false);
  expect(d.upcoming.some(x=>x.id==='boat-parade')).toBe(false);
  const t=townHomeModel('tampa',{city:'Tampa',state:'FL'},now);
  expect(t.upcoming.some(x=>x.id==='boat-parade')).toBe(true);
 });
 it('routes all canonical town highlights to the same renderer, not an allowlist',()=>{
  const route=readFileSync('src/pages/TownDirectoryPage.tsx','utf8');
  expect(route).toContain('if (!showDirectory)');
  expect(route).toContain('town={city!} location={location}');
  expect(route).not.toContain('isPilotTown(');expect(route).not.toContain('UnifiedStandardTownHome');
  expect(route).toContain('if (isCountyPath(state,city))');expect(route).toContain('TownMapBusinesses');
 });
});

it('keeps the Main Street mission and both local and nationwide shopping routes in every town template',()=>{
 const template=readFileSync('src/components/daytonaMarket.js','utf8');
 expect(MAIN_STREET_HEADLINE).toBe('Beezio — Bringing Business Back to Main Street.');
 expect(MAIN_STREET_TAGLINE).toBe('Shop Local. Sell Everywhere.');
 expect(landingPages['/'].heading).toBe(MAIN_STREET_HEADLINE);
 expect(landingPages['/'].description.startsWith(MAIN_STREET_TAGLINE)).toBe(true);
 expect(template).toContain('<h1>${MAIN_STREET_HEADLINE}</h1><p class="main-street-tagline">${MAIN_STREET_TAGLINE}</p>');
 expect(template).toContain('Beezio. It’s your store.');
 expect(template).toContain('live(PATHS.local)');
 expect(template).toContain('live(PATHS.nationwide)');
});


it('provides distinct local and nationwide shopping paths and affordable merchant onboarding on the common town template',()=>{
 const template=readFileSync('src/components/daytonaMarket.js','utf8');
 const head=template.split('<header class="feed-mast">')[1].split('</header>')[0];
 expect(head).toContain('href="${live(PATHS.local)}">Shop Local');
 expect(template).toContain("['Marketplace','',PATHS.nationwide]");
 expect(head).toContain('List or claim your business');
 expect(template).toContain('Find &amp; claim your business');
 expect(template).toContain('Optional local promotional upgrades are separate.');
 expect(template).toContain('support@beezio.co');
 expect(template).not.toContain('Optional promotions and affiliates.');
 const shelf=readFileSync('src/components/TownHomeShelf.tsx','utf8');
 for(const category of ['Shop Local','Restaurants','Daily Deals','Local Businesses','Events','Homes','Cars','Local Services','Rentals','Lodging','Things to Do']) expect(shelf).toContain("label: '"+category+"'");
 const county=readFileSync('src/components/GranvilleCountyGuide.tsx','utf8');
 expect(county).toContain("localFrontDoorScopePath('nationwide',area,search)");
 expect(county).toContain('List your business free');
 const inventory=readFileSync('src/components/TownNearbyInventory.tsx','utf8');
 expect(inventory).toContain("scope !== 0 && ['shipping', 'both']");
 expect(inventory).toContain('Shop local products');
 expect(inventory).toContain('Products that ship to your area');
 expect(inventory).toContain('row.profiles?.full_name');
 expect(inventory).toContain("catalogStatus === 'error'");
 expect(inventory).toContain("catalogStatus === 'ready'");
});

 it('uses the approved navy and gold template and puts local shopping before promotions',()=>{
  const page=readFileSync('src/components/daytonaMarket.js','utf8');
  const css=readFileSync('src/components/mainStreetApproved.css','utf8');
  expect(css).toContain('#102c48'); expect(css).toContain('#ffd02c'); expect(css).toContain('#121c28');
  expect(page).toContain('<h1>${MAIN_STREET_HEADLINE}</h1>');
  for (const path of ['src/components/GranvilleCountyGuide.tsx','src/pages/FrontDoorPage.tsx']) {
    const source = readFileSync(path,'utf8');
    expect(source).toContain('{MAIN_STREET_HEADLINE}</h1>');
    expect(source).toContain('{MAIN_STREET_TAGLINE}</p>');
    expect(source).not.toContain('Every Main Street.');
  }
  const body=page.split('root.innerHTML=')[1];
  const order=['data-daytona-first-deals','data-town-featured-mount','data-town-marketplace-section','data-town-local-storefronts','data-town-local-restaurants','main-street-around-grid','data-town-national-products'];
  for(let i=1;i<order.length;i++) expect(body.indexOf(order[i])).toBeGreaterThan(body.indexOf(order[i-1]));
  expect(body).not.toContain('data-town-giveaway-banner');
  const onboarding=readFileSync('src/pages/OnboardingPage.tsx','utf8');
  for(const path of ['/business/community','/store-builder','/business/products/add']) expect(onboarding).toContain(path);
 });

it('preserves Main Street branding with a bright shopper layout on desktop and narrow screens',()=>{
 const page=readFileSync('src/components/daytonaMarket.js','utf8');
 const css=readFileSync('src/components/mainStreetApproved.css','utf8');
 expect(css).toContain('--ms-canvas:#f8f5ef;--ms-surface:#fff;--ms-ink:#102c48;--ms-muted:#46566a;--ms-border:#dbdedf');
 expect(css).toContain('grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)!important');
 expect(css).toContain('grid-template-columns:minmax(0,1.65fr) minmax(0,1fr)!important');
 expect(page).toContain('main-street-topnav');
 expect(page).toContain('Main Street illustration');
 const sectionOrder=['data-daytona-first-deals','data-town-featured-mount','data-town-marketplace-section','data-town-local-storefronts','data-town-local-restaurants','main-street-around-grid','main-street-national-row','class="main-street-secondary"','class="daytona-lodging"'];
 const body=page.split('root.innerHTML=')[1];
 let previous=-1;
 for(const marker of sectionOrder){const next=body.indexOf(marker); expect(next).toBeGreaterThan(previous);previous=next;}
 for(const file of ['main-street','town-3','town-4','town-5','town-6','town-7']) expect(readFileSync('public/main-street/'+file+'.jpg').length).toBeGreaterThan(10000);
 const inventory=readFileSync('src/components/TownNearbyInventory.tsx','utf8');
 expect(inventory).toContain("setScopeChoice('local')");
 expect(inventory).toContain("setScopeChoice('nationwide')");
 expect(page).not.toContain('Discover local. Win local.');
});

it('restores approved town photos in the visible masthead, with a bounded labeled fallback',()=>{
 const page=readFileSync('src/components/daytonaMarket.js','utf8');
 expect(page).toContain('[photo,hero,sourcedTownHero,mainStreetIllustration].find');
 expect(page).toContain('data-town-brand-hero data-town-hero>${heroMarkup(chooseTownHero())}');
 expect(page).not.toContain('data-town-photo-details');
 expect(page).toContain('failedTownHeroPhotos.add(src)');
 expect(page).toContain("preferredTownHero=event.detail;handleHero(preferredTownHero)");
});
it('does not let a legacy horizontal carousel force deal rows off-screen or leave empty shelves visible',()=>{
 const css=readFileSync('src/components/mainStreetApproved.css','utf8');
 expect(css).toContain('grid-auto-flow:row!important;grid-auto-columns:auto!important;grid-auto-rows:auto!important');
 expect(css).toContain('.daytona-first-deals [data-town-photo-grid][hidden]');
 expect(css).toContain('grid-template-rows:none!important;align-items:start!important');
 expect(css).toContain('aspect-ratio:16/10!important;height:auto!important;min-height:0!important');
 expect(css).toContain('.town-savings,.town-savings-card,.bz-stay');
 expect(css).toContain('.town-savings .town-savings-primary{background:var(--ms-gold)!important;color:var(--ms-navy)!important}');
});
