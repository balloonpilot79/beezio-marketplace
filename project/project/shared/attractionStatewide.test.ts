import {describe,it,expect} from 'vitest';
import {townDirectDeals,townDirectDealSearchData} from './townDirectDeals';
import {currentTownSpecials,regionalAttractionSpecials,nationalTravelSpecials} from '../src/utils/townSpecials';
import feed from '../public/data/local-specials.json';
const now=Date.parse('2026-12-30T20:45:00Z');
describe('statewide and national destination offers',()=>{
 it('automatically places six Iowa attractions in any Iowa town, including new towns; not local coupons',()=>{
  for(const city of ['ottumwa','ankeny','new-town']){
   const page=townDirectDeals('IA',city,now)!;
   expect(page.regionalAttractions.filter(x=>x.destination.state==='IA')).toHaveLength(6);
   expect(page.deals.some(x=>x.id==='altoona-adventureland-season-pass-2027')).toBe(false);
   expect(page.nationalAttractions.some(x=>x.merchant==='Dollywood'&&x.destination.city==='Pigeon Forge')).toBe(true);
   expect(page.nationalAttractions.some(x=>x.id==='orlando-gatorland-fl-resident-2026')).toBe(false);
  }
  expect(townDirectDeals('IA','altoona',now)?.deals.some(x=>x.id==='altoona-adventureland-season-pass-2027')).toBe(true);
  expect(townDirectDealSearchData('IA','ottumwa',now)?.content).toContain('Destination: Altoona, IA');
 });
 it('shows Florida residence offers only to Florida state browsing, and never past earlier expiry or 14 days',()=>{
  expect(regionalAttractionSpecials(feed,{city:'Pensacola',state:'FL'},now).some(x=>x.id==='orlando-gatorland-fl-resident-2026')).toBe(true);
  expect(regionalAttractionSpecials(feed,{city:'Pensacola',state:'FL'},Date.parse('2027-01-01T05:00:00Z')).some(x=>x.id==='orlando-gatorland-fl-resident-2026')).toBe(false);
  const late=Date.parse('2027-01-13T20:41:00Z');
  expect(regionalAttractionSpecials(feed,{city:'Ottumwa',state:'IA'},late).some(x=>x.id==='des-moines-sky-zone-annual-pass-2027')).toBe(false);
  expect(nationalTravelSpecials(feed,late).some(x=>x.id==='altoona-adventureland-season-pass-2027')).toBe(false);
 });
 it('honors administrator disabled status and labels freshness separately from merchant end date',()=>{
  const row=feed.offers.find(x=>x.id==='altoona-adventureland-season-pass-2027')!;
  const area={city:'Altoona',state:'IA'};
  expect(currentTownSpecials({version:1,offers:[row]},area,now)[0].expiryKind).toBe('review');
  expect(currentTownSpecials({version:1,offers:[{...row,enabled:false}]},area,now)).toEqual([]);
  expect(townDirectDeals('IA','altoona',now)?.deals.find(x=>x.id===row.id)?.sub).toContain('Recheck by');
 });
});
