import { describe,it,expect } from 'vitest';
import {currentTownMenuValues,expandTacoJohnMenu,tacoJohnLocations,expandSubwayMenu,subwayLocations,expandMenuCampaignRegistry,menuCampaignRegistry} from './townMenuValue';
const now=Date.parse('2026-12-30T15:00:00Z');
describe('official localized menu deals',()=>{
 it('returns exact-town public menu prices, not universal coupons',()=>{
  const local=currentTownMenuValues({city:'Ottumwa',state:'IA'},now);
  expect(local.map(x=>x.id)).toContain('ottumwa-taco-johns-menu-5');
  expect(local).toHaveLength(5);
  expect(local.every(x=>x.url.startsWith('https://'))).toBe(true);
  expect(currentTownMenuValues({city:'Daytona Beach',state:'FL'},now)).toHaveLength(0);
  expect(currentTownMenuValues({city:'Carroll',state:'IA'},Date.parse('2026-12-30T16:00:00Z'))).toHaveLength(4);
  expect(expandTacoJohnMenu(tacoJohnLocations.map(x=>({...x,enabled:x.city!=='Carroll'}))).every(x=>x.city==='Ottumwa')).toBe(true);
 });
 it('one reviewed Subway campaign reaches seven new towns and one location toggle removes only that town',()=>{
  const n=Date.parse('2026-12-30T17:18:00Z');
  expect(currentTownMenuValues({city:'Carroll',state:'IA'},n)).toHaveLength(5);
  expect(currentTownMenuValues({city:'Lakeland',state:'FL'},n).map(x=>x.id)).toEqual(['lakeland-subway-menu-of-day']);
  // The historical Dec 30 assertion covers the original eight reviewed stores;
  // later verified additions must not make the historical fixture fail.
  expect(expandSubwayMenu(subwayLocations.filter(x=>Date.parse(x.checkedAt)<=n))).toHaveLength(8);
  const pilot=['Juneau','Rainbow City','Safford','Exeter','Farmersville','Paradise','Rio Vista'];
  expect(expandSubwayMenu(subwayLocations).filter(x=>pilot.includes(x.city)).map(x=>x.city).sort()).toEqual([...pilot].sort());
  expect(currentTownMenuValues({city:'Juneau',state:'AK'},n)).toHaveLength(0);
  expect(currentTownMenuValues({city:'Juneau',state:'AK'},Date.parse('2027-01-01T12:00:00Z')).map(x=>x.id)).toContain('juneau-subway-menu-of-day');
  const disabled=expandMenuCampaignRegistry({...menuCampaignRegistry,campaigns:menuCampaignRegistry.campaigns.map(c=>({...c,enabled:c.id!=='subway-menu-of-day'}))});
  expect(disabled).toHaveLength(8);expect(disabled.every(x=>x.merchant==='Taco John’s')).toBe(true);
  expect(expandSubwayMenu(subwayLocations.map(x=>({...x,enabled:x.city!=='Lakeland'}))).map(x=>x.city)).not.toContain('Lakeland');
  expect(currentTownMenuValues({city:'Lakeland',state:'FL'},Date.parse('2027-01-06T17:17:00Z'))).toHaveLength(0);
 });
 it('removes unreviewed menu listings when the verification window closes',()=>{
  expect(currentTownMenuValues({city:'Ottumwa',state:'IA'},Date.parse('2027-01-06T14:00:00Z'))).toHaveLength(0);
 });
});
describe('automatic metro menu coverage',()=>{
 it('shares the nearest independently verified restaurant with a nearby town, labeled accurately',()=>{
   const now=Date.parse('2026-12-30T17:18:00Z');
   const offers=currentTownMenuValues({city:'Hollywood',state:'FL'},now);
   expect(offers).toHaveLength(1);
   expect(offers[0]).toMatchObject({city:'Fort Lauderdale',state:'FL',nearbyMiles:8.8});
   expect(offers[0].terms).toContain('Nearby in Fort Lauderdale');
   expect(currentTownMenuValues({city:'Hollywood',state:'FL'},Date.parse('2027-01-06T17:17:00Z'))).toHaveLength(0);
   expect(currentTownMenuValues({city:'Hollywood',state:'IA'},now)).toHaveLength(0);
 });
});
