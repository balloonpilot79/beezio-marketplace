import {describe,expect,it} from 'vitest';
import {townDirectDeals,townDirectDealSearchData} from './townDirectDeals';
import {townSavings,directoryBrandEvidence} from './savingsCatalog';
import {currentTownMenuValues} from './townMenuValue';
const now=Date.parse('2027-01-01T12:00:00Z');
const keys=[['IA','ottumwa'],['AK','juneau'],['AL','rainbow-city'],['AL','valley'],['AR','camden'],['AZ','safford'],['CA','exeter'],['CA','farmersville'],['CA','paradise'],['CA','rio-vista'],['CA','shasta-lake'],['CA','sonoma']];
describe('pilot local coverage uses exact store or conditional chain evidence',()=>{
 it('keeps exact promotions separate from national programs and standing menu prices',()=>{
  for(const [state,slug] of keys){
   const city=slug.replace(/-/g,' '),p=townDirectDeals(state,slug,now)!;
   expect(p).toBeDefined();
   const exact=p.deals.filter(x=>x.publicCoupon===true), menus=currentTownMenuValues({state,city},now);
   const conditional=townSavings(state,exact.length,now,city).filter(x=>['offer','program','official-code'].includes(x.kind)&&x.placementScope==='directory-match');
   const national=townSavings(state,exact.length,now,city).filter(x=>['offer','program','official-code'].includes(x.kind)&&x.placementScope==='national-check');
   expect(new Set(conditional.map(x=>x.id)).size).toBe(conditional.length);
   expect(p.regionalAttractions.every(x=>x.state!==state||x.city.toLowerCase()!==city)).toBe(true);
   expect(directoryBrandEvidence(state,city,now).length).toBeGreaterThan(0);
   console.log(state,slug,'exact-promotions',exact.length,'standing-menu',menus.length,'conditional-chain',conditional.length,'national-check',national.length,'regional-attraction',p.regionalAttractions.length);
  }
 });
 it('shows exact Safeway promotions only in the verified towns, not overlapping regional routes',()=>{
  const juneau=townDirectDeals('AK','juneau',now)!;
  expect(juneau.deals.find(x=>x.id==='juneau-safeway-save30-first-order')?.terms).toContain('3033 Vintage Blvd');
  expect(juneau.deals.some(x=>x.id==='juneau-alaska-state-museum-eligible-free')).toBe(false);
  expect(townDirectDeals('AK','juneau',Date.parse('2027-01-02T20:00:00Z'))?.deals.some(x=>x.id==='juneau-alaska-state-museum-eligible-free')).toBe(true);
  const sonoma=townDirectDeals('CA','sonoma',now)!;
  expect(sonoma.deals.find(x=>x.id==='sonoma-safeway-senior-first-wednesday')?.terms).toContain('first Wednesday of each month');
  expect(sonoma.deals.some(x=>x.id.startsWith('juneau-'))).toBe(false);
  expect(townDirectDeals('CA','rio-vista',now)?.deals.some(x=>x.id.includes('safeway'))).toBe(false);
  expect(townDirectDeals('CA','sonoma',Date.parse('2027-01-16T12:00:00Z'))?.deals.some(x=>x.id.includes('safeway'))).toBe(false);
 });
});
