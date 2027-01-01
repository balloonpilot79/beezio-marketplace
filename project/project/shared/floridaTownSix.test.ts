import {describe,expect,it} from 'vitest';
import {existsSync} from 'node:fs';
import {townDirectDeals,townDirectDealSearchData} from './townDirectDeals';
import {currentTownSpecials} from '../src/utils/townSpecials';
import {reviewedDealPhoto} from '../src/utils/reviewedDealPhoto';
import feed from '../public/data/local-specials.json';
const now=Date.parse('2026-12-31T21:00:00Z');
const expired=Date.parse('2027-01-14T20:30:00Z');
const cases=[
 ['fernandina-beach','Fernandina Beach',['fernandina-beach-tastys-tuesday-kids','fernandina-beach-amelia-museum-free-fridays','fernandina-fort-clinch-resident-camping','fernandina-anchor-trolley-kids-eligible','fernandina-hampton-advance-rate','fernandina-egans-creek-free-trails','fernandina-dicks-wings-wednesday-five-free']],
 ['mount-dora','Mount Dora',['mount-dora-froggers-sunday-pizza','mount-dora-froggers-monday-wings','mount-dora-froggers-wednesday-burger','mount-dora-chilis-three-for-me','mount-dora-rusty-anchor-under-six-free','mount-dora-beefs-thursday-philly']],
 ['new-smyrna-beach','New Smyrna Beach',['new-smyrna-beach-marine-discovery-eco-tour','new-smyrna-beach-marine-discovery-free-grounds','new-smyrna-beach-beefs-thursday-philly','new-smyrna-beach-museum-free-eligibility','new-smyrna-beach-sugar-mill-free-entry','new-smyrna-beach-dunes-annual-pass','new-smyrna-sonesta-direct-ten','new-smyrna-addicted-charters-service-discount']],
] as const;
const all=cases.flatMap(([, , ids])=>ids);
describe('Six independently scoped Florida savings in each reviewed town',()=>{
 it.each(cases)('%s has six local promotional offers plus separately counted free attractions rather than regional filler',(slug,city,ids)=>{
  const page=townDirectDeals('FL',slug,now)!;
  const local=page.deals.filter(d=>(all as readonly string[]).includes(d.id));
  expect(local.map(d=>d.id).sort()).toEqual([...ids].sort());
  const permanentlyFree = feed.offers.filter(row => 'permanentFreeAccess' in row && row.permanentFreeAccess === true).map(row => row.id);
  expect(permanentlyFree.sort()).toEqual(['fernandina-egans-creek-free-trails','new-smyrna-beach-marine-discovery-free-grounds','new-smyrna-beach-sugar-mill-free-entry'].sort());
  expect(local.filter(d=>!permanentlyFree.includes(d.id))).toHaveLength(6);
  expect(new Set(local.map(d=>d.merchant)).size).toBeGreaterThanOrEqual(4);
  const expiredOffers=currentTownSpecials(feed,{city,state:'FL'},expired);
  expect(expiredOffers.some(d=>(all as readonly string[]).includes(d.id))).toBe(false);
  for(const d of local){
   const photo=reviewedDealPhoto(d);
   if(photo){expect(photo.source).toContain('commons.wikimedia.org');expect(existsSync('public'+photo.url)).toBe(true);if(photo.brandMark)expect(photo.url).toContain('approved-merchants/');else expect(photo.credit).toContain('resized');}
   else {expect(d.photo).toBeNull();expect(townDirectDealSearchData('FL',slug,now)?.content).toContain(d.sharePath);expect(townDirectDealSearchData('FL',slug,now,d.id)?.content).toContain(d.url.replaceAll('&','&amp;'));}
  }
 });
 it('keeps regional destination offers distinct and local meals local',()=>{
  const different=townDirectDeals('FL','orlando',now)!;
  expect(different.deals.some(d=>(all as readonly string[]).includes(d.id))).toBe(false);
  expect(different.regionalAttractions.filter(d=>(all as readonly string[]).includes(d.id)).every(d=>d.destination.state==='FL')).toBe(true);
  expect(different.regionalAttractions.some(d=>d.id==='mount-dora-froggers-monday-wings')).toBe(false);
  expect(different.regionalAttractions.some(d=>d.id==='new-smyrna-beach-dunes-annual-pass')).toBe(true);
 });
});
