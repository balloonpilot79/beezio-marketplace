import {couponSharePlan,couponSellerMessages} from './couponSharePlan';
import {expect,it} from 'vitest';
it('makes a truthful local card with free seller invitation and repeat visit CTA',()=>{
 const n=Date.parse('2026-12-30T16:00:00Z');
 const x=couponSharePlan('ia','ottumwa',n,'ottumwa-subway-menu-of-day');
 expect(x?.merchant).toBe('Subway');expect(x?.title).toContain('$6.99');expect(x?.title).toContain('check today');expect(x?.town).toBe('Ottumwa, IA');expect(x?.footer).toContain('daily');expect(x?.url).toContain('/ottumwa/deals/');expect(x?.approvalRequired).toBe(true);expect(x?.photo.credit).toBeTruthy();
 expect(couponSellerMessages).toHaveLength(6);
 expect(couponSharePlan('ia','ottumwa',Date.parse('2027-01-07T16:00:00Z'),'ottumwa-subway-menu-of-day')).toBeNull();
});
