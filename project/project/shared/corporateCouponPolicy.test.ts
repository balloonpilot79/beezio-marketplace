import { describe,expect,it } from 'vitest';
import { corporateCouponFeed,isCorporateCouponMerchant } from './corporateCouponPolicy';
import { townDirectDeals,townDirectDealSearchData } from './townDirectDeals';
describe('corporate automated coupons and merchant-owned local posts are separate',()=>{
 it('accepts explicit reviewed chain names only, not name lookalikes',()=>{
  expect(isCorporateCouponMerchant('McDonald’s')).toBe(true);expect(isCorporateCouponMerchant('Publix')).toBe(true);
  expect(isCorporateCouponMerchant('Publix independent reseller')).toBe(false);
  expect(isCorporateCouponMerchant('Godfrey’s Ale House')).toBe(false);
  expect(corporateCouponFeed({version:1,offers:[{merchant:'Publix'},{merchant:'A local shop'}]})).toEqual({version:1,offers:[{merchant:'Publix'}]});
 });
 it('shows three newly matched stores only in their own towns, with explicit cutoff',()=>{
  const date=Date.parse('2026-12-30T16:30:00Z');
  for(const [town,id] of [['pensacola','pensacola-publix-1316-club-welcome-2026-12-31'],['seminole','seminole-publix-1320-club-welcome-2026-12-31'],['st-petersburg','st-petersburg-publix-2094-club-welcome-2026-12-31']]){
   const page=townDirectDeals('FL',town,date);expect(page?.deals.find(d=>d.id===id)?.merchant).toBe('Publix');
   expect(townDirectDeals('FL','daytona-beach',date)?.deals.some(d=>d.id===id)).toBe(false);
   expect(townDirectDeals('FL',town,Date.parse('2027-01-01T07:00:00Z'))?.deals.some(d=>d.id===id)).toBe(false);
  }
  expect(townDirectDealSearchData('IA','ottumwa',date,'ottumwa-godfreys-game-day-2027-01-25')?.noindex).toBe(true);
 });
});
