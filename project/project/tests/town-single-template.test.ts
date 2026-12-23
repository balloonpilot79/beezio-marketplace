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
  expect(same.cfg.state).toBe('TN');expect(same.visitor?.photo).toBe('sunsphere');expect(same.localDeals.some(x=>x.merchant==='Sunsphere')).toBe(true);
  const other=townHomeModel('orlando',{city:'Orlando',state:'OK'},now);
  expect(other.cfg.photo).toBeNull();expect(other.localDeals).toEqual([]);expect(other.upcoming).toEqual([]);
 });
 it('preserves the verified Pigeon Forge visitor offer and local lodging inputs',()=>{
  const m=townHomeModel('pigeon-forge',{city:'Pigeon Forge',state:'TN'},now);
  expect(m.visitor?.photo).toBe('wonderworks');
  expect(m.localDeals.find(d=>d.id==='visitor-wonderworks')?.photo?.url).toBe('/tourism/wonderworks.webp');
  expect(m.localDeals.find(d=>d.id==='visitor-wonderworks')?.url).toContain('wonderworksonline.com');
 });
 it('keeps Daytona deals but removes only the cancelled Daytona parade',()=>{
  const d=townHomeModel('daytona-beach',{city:'Daytona Beach',state:'FL'},now);
  expect(d.localDeals.some(x=>x.id==='mcks-burger')).toBe(true);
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
 expect(template).toContain('Bringing Business Back to Main Street.');
 expect(template).toContain('Shop Local. Sell Everywhere.');
 expect(template).toContain('Beezio. It’s your store.');
 expect(template).toContain('live(PATHS.local)');
 expect(template).toContain('live(PATHS.nationwide)');
});


it('provides distinct local and nationwide shopping paths and affordable merchant onboarding on the common town template',()=>{
 const template=readFileSync('src/components/daytonaMarket.js','utf8');
 const head=template.split('<header class="feed-mast">')[1].split('</header>')[0];
 expect(head).toContain('href="${live(PATHS.local)}">Shop local');
 expect(head).toContain('href="${live(PATHS.nationwide)}">Shop nationwide');
 expect(head).toContain('List or claim your business');
 expect(template).toContain('Find &amp; claim your business');
 expect(template).toContain('Affiliates and promotional upgrades are optional.');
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
