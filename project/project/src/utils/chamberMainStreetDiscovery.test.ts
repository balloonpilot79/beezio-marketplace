import {describe,expect,it} from 'vitest';
import {getLocalActivity} from './localActivity';
import {marketplaceEligible,marketplaceProximity,type MarketplaceGeo} from './marketplaceNearby';
const home={city:'Ottumwa',state:'IA',zip:'52501'};
const nearby={city:'Oskaloosa',state:'IA',zip:'52577'};
const far={city:'Oxford',state:'NC',zip:'27565'};
const geo:MarketplaceGeo={zip:new Map([['52501',[41.02,-92.41]],['52577',[41.30,-92.65]],['27565',[36.31,-78.59]]]),cities:new Map()};
describe('Main Street shopper discovery',()=>{
 it('keeps an exact home-town placement out of another town’s promoted feed',()=>{
  const rows=[{...home,id:'chamber',chamber_home_town_only:true},{...home,id:'ordinary'},{...nearby,id:'neighbor'}];
  expect(getLocalActivity(rows,home,geo.zip,10).map(r=>r.id)[0]).toBe('chamber');
  expect(getLocalActivity(rows,nearby,geo.zip,10).map(r=>r.id)).toContain('ordinary');
  expect(getLocalActivity(rows,nearby,geo.zip,10).map(r=>r.id)).not.toContain('chamber');
 });
 it('calculates exact home town, nearby and far-away distance correctly',()=>{
  expect(marketplaceProximity(home,home,geo).distance).toBe(0);
  expect(marketplaceProximity(nearby,home,geo).distance).toBeLessThan(30);
  expect(marketplaceProximity(far,home,geo).distance).toBeGreaterThan(500);
 });
 it('keeps pickup and services local while permitting opted-in nationwide shippable stock',()=>{
  expect(marketplaceEligible({distribution_scope:'nationwide',fulfillment:{kind:'shipping',region:far}},home)).toBe(true);
  expect(marketplaceEligible({distribution_scope:'local',fulfillment:{kind:'shipping',region:far}},home)).toBe(false);
  expect(marketplaceEligible({distribution_scope:'nationwide',fulfillment:{kind:'pickup',city:far.city,state:far.state,zipCodes:[far.zip]}},home)).toBe(false);
  expect(marketplaceEligible({distribution_scope:'nationwide',fulfillment:{kind:'pickup',city:home.city,state:home.state,zipCodes:[home.zip]}},home)).toBe(true);
  expect(marketplaceEligible({distribution_scope:'nationwide',fulfillment:{kind:'service',city:home.city,state:home.state,zipCodes:[home.zip]}},home)).toBe(false);
 });
});
