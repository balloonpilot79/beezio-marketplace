import { describe, expect, it } from 'vitest';
import { townDirectDeals, townDirectDealSearchData } from './townDirectDeals';
import feed from '../public/data/local-specials.json';
import { nationalTravelSpecials, regionalAttractionSpecials } from '../src/utils/townSpecials';
import { couponMerchantOptions } from '../src/utils/couponMerchants';
const now = Date.parse('2026-12-29T22:00:00Z');
describe('two-town source-backed coupon previews', () => {
 it('keeps independent source records archived but reserves visible coupons for corporate brands', () => {
  const ia=townDirectDeals('IA','ottumwa',now)!.deals, fl=townDirectDeals('FL','daytona-beach',now)!.deals;
  expect(ia.some(x=>x.id==='ottumwa-godfreys-game-day-2027-01-25')).toBe(false);
  expect(feed.offers.some(x=>x.id==='ottumwa-godfreys-game-day-2027-01-25')).toBe(true);
  expect(fl.some(x=>x.id==='daytona-barefoot-beach-day-2027-02-14')).toBe(false);
  expect(ia.some(x=>x.id==='daytona-barefoot-beach-day-2027-02-14')).toBe(false);
  expect(fl.some(x=>x.id==='ottumwa-godfreys-game-day-2027-01-25')).toBe(false);
  expect(couponMerchantOptions(ia).some(x=>x.label==='Godfrey’s Ale House')).toBe(false);
  expect(couponMerchantOptions(fl).some(x=>x.label==='Barefoot Philosophy')).toBe(false);
  expect(townDirectDeals('IA','ottumwa',Date.parse('2027-01-26T06:00:00Z'))!.deals.some(x=>x.id==='ottumwa-godfreys-game-day-2027-01-25')).toBe(false);
  expect(townDirectDeals('FL','daytona-beach',Date.parse('2027-02-15T05:00:00Z'))!.deals.some(x=>x.id==='daytona-barefoot-beach-day-2027-02-14')).toBe(false);
 });
 it('allows destination travel without calling it local and excludes distant and expired day-trip deals', () => {
  const fl=townDirectDeals('FL','daytona-beach',now)!;
  expect(fl.regionalAttractions.some(x=>x.merchant==='Gatorland' && x.destination.city==='Orlando')).toBe(true);
  expect(fl.deals.some(x=>x.merchant==='Gatorland')).toBe(false);
  expect(regionalAttractionSpecials(feed,{city:'Ottumwa',state:'IA'},now)).toHaveLength(0);
  expect(regionalAttractionSpecials(feed,{city:'Daytona Beach',state:'FL'},Date.parse('2027-01-01T05:00:00Z')).some(x=>x.id==='orlando-gatorland-visit-orlando-2026')).toBe(false);
  const travel=nationalTravelSpecials(feed,now);expect(travel.some(x=>x.merchant==='Walt Disney World Resort' && x.destination.state==='FL')).toBe(true);
  expect(townDirectDeals('IA','ottumwa',now)!.deals.some(x=>x.merchant==='Walt Disney World Resort')).toBe(false);
 });
});
it('keeps real lodging offers scoped to Daytona, Kissimmee and Fort Lauderdale, and allows vacation discovery nationally', () => {
 const rows = [['daytona-beach','daytona-comfort-inn-holiday-2026'],['kissimmee','kissimmee-legacy-third-night-2027'],['fort-lauderdale','fort-lauderdale-maren-advance-2027']] as const;
 const n=Date.parse('2026-12-30T16:30:00Z');
 for (const [city,id] of rows) {
  const deals=townDirectDeals('FL',city,n)!.deals;
  expect(deals.find(x=>x.id===id)).toMatchObject({kind:'lodging',publicCoupon:true});
  const search=townDirectDealSearchData('FL',city,n,id)!; expect(search.noindex).toBe(false); expect(search.content).toContain('See official offer'); expect(search.content).not.toContain('Beezio graphic');
  expect(deals.filter(x=>rows.some(([otherCity,otherId])=>city!==otherCity&&x.id===otherId))).toHaveLength(0);
  expect(nationalTravelSpecials(feed,n).some(x=>x.id===id)).toBe(true);
 }
 expect(townDirectDeals('FL','daytona-beach',Date.parse('2027-01-01T05:00:00Z'))?.deals.some(x=>x.id===rows[0][1])).toBe(false);
 expect(townDirectDeals('FL','kissimmee',Date.parse('2027-04-01T04:00:00Z'))?.deals.some(x=>x.id===rows[1][1])).toBe(false);
 expect(regionalAttractionSpecials(feed,{city:'Daytona Beach',state:'FL'},n).every(x=>x.category==='attraction')).toBe(true);
});
it('shows actual restaurant offers in their own markets with redemption restrictions', () => {
 const n=Date.parse('2026-12-30T16:30:00Z');
 const d=townDirectDeals('FL','daytona-beach',n)!.deals,k=townDirectDeals('FL','kissimmee',n)!.deals,f=townDirectDeals('FL','fort-lauderdale',n)!.deals;
 expect(d.find(x=>x.id==='daytona-bubba-gump-dip-2026')?.terms).toContain('Daytona CVB');
 expect(d.find(x=>x.id==='daytona-dicks-convention-2027')?.sub).toContain('attendees only');
 expect(k.some(x=>x.id==='kissimmee-susanas-first-order-2026')).toBe(false);
 expect(f.some(x=>x.id==='fort-lauderdale-bos-badge-2027')).toBe(false);
 expect(f.some(x=>x.id==='daytona-bubba-gump-dip-2026')).toBe(false);
 expect(townDirectDeals('FL','kissimmee',Date.parse('2027-01-01T05:00:00Z'))?.deals.some(x=>x.id==='kissimmee-susanas-first-order-2026')).toBe(false);
});

it('scopes store-selected Club Publix promotions and removes them at the enrollment deadline', () => {
 const n=Date.parse('2026-12-30T16:30:00Z');
 const rows=[['daytona-beach','daytona-beach-publix-1664-club-welcome-2026'],['kissimmee','kissimmee-publix-707-club-welcome-2026'],['fort-lauderdale','fort-lauderdale-publix-1094-club-welcome-2026'],['orlando','orlando-publix-1131-club-welcome-2026']];
 for(const [city,id] of rows){const page=townDirectDeals('FL',city,n)!;expect(page.deals.find(x=>x.id===id)).toMatchObject({merchant:'Publix',kind:'grocery',art:'$5 off $20+'});expect(page.deals.filter(x=>rows.some(([other,otherId])=>city!==other&&x.id===otherId))).toHaveLength(0);expect(page.deals.find(x=>x.id===id)?.sub).toContain('Sign up by Dec 31');expect(townDirectDeals('FL',city,Date.parse('2027-01-01T05:00:00Z'))!.deals.some(x=>x.id===id)).toBe(false);}
 expect(townDirectDeals('IA','ottumwa',n)!.deals.some(x=>x.id.includes('publix-'))).toBe(false);
 const search=townDirectDealSearchData('FL','daytona-beach',n)!;expect(search.content).toContain('Want your business promoted?');expect(search.content).toContain('mailto:support@beezio.co');
});

it('shows a verified large-city lodging package in Tampa until its dated cutoff only',()=>{
 const n=Date.parse('2026-12-30T16:30:00Z'),id='tampa-ac-hotel-breakfast-two-2027';
 const tampa=townDirectDeals('FL','tampa',n)!;
 expect(tampa.deals.find(x=>x.id===id)).toMatchObject({kind:'lodging',art:'Breakfast for 2'});
 expect(tampa.deals.find(x=>x.id===id)?.sub).toContain('Ends');
 expect(townDirectDeals('FL','daytona-beach',n)?.deals.some(x=>x.id===id)).toBe(false);
 expect(townDirectDeals('FL','tampa',Date.parse('2027-07-01T04:00:00Z'))?.deals.some(x=>x.id===id)).toBe(false);
});
