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

describe('reviewed destination savings for the consolidated shopper release',()=>{
 const checkedAt=Date.parse('2026-12-31T04:05:00Z');
 const added=['key-west-fury-birthday-free','albuquerque-balloon-museum-free-admission','chicago-field-museum-museums-for-all','myrtle-beach-skywheel-vip-savings','daytona-rolex-24-2027-govx'];
 it('shows real destination offers without presenting them as local elsewhere',()=>{
  const selected=feed.offers.filter(row=>added.includes(row.id));
  expect(selected).toHaveLength(5);
  for(const row of selected){
   const isolated={version:1,offers:[row]};
   expect(currentTownSpecials(isolated,{city:row.city,state:row.state},checkedAt).map(x=>x.id)).toContain(row.id);
   expect(currentTownSpecials(isolated,{city:'Ottumwa',state:'IA'},checkedAt)).toEqual([]);
   expect(regionalAttractionSpecials(isolated,{city:'another-town',state:row.state},checkedAt)[0]?.destination).toEqual({city:row.city,state:row.state});
   expect(nationalTravelSpecials(isolated,checkedAt).map(x=>x.id)).toContain(row.id);
   expect(nationalTravelSpecials(isolated,Date.parse('2027-01-14T04:00:01Z'))).toEqual([]);
  }
 });
 it('keeps the Rolex event end even after successful re-verification',()=>{
  const row=feed.offers.find(x=>x.id==='daytona-rolex-24-2027-govx')!;
  const refreshed={version:1,offers:[{...row,verifiedAt:'2027-01-30T12:00:00Z'}]};
  expect(nationalTravelSpecials(refreshed,Date.parse('2027-01-31T20:00:00Z')).map(x=>x.id)).toContain(row.id);
  expect(nationalTravelSpecials(refreshed,Date.parse('2027-02-01T05:00:01Z'))).toEqual([]);
 });
});
