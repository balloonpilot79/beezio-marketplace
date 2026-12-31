import { expect,it } from 'vitest';
import { verifiedCouponAffiliateLink } from './couponAffiliateLinks';
it('does not create or substitute a commission link without explicit offer-level approval',()=>{
 const now=Date.parse('2026-12-30');
 const row={offerId:'a',provider:'viator',url:'https://www.viator.com/tours/example',validUntil:'2027-01-01',approvedForPublication:true};
 expect(verifiedCouponAffiliateLink('a',now)).toBeNull();
 expect(verifiedCouponAffiliateLink('a',now,[row])).toEqual(row);
 expect(verifiedCouponAffiliateLink('b',now,[row])).toBeNull();
 expect(verifiedCouponAffiliateLink('a',now,[{...row,approvedForPublication:false}])).toBeNull();
 expect(verifiedCouponAffiliateLink('a',now,[{...row,url:'https://viator.com.evil.example/a'}])).toBeNull();
 expect(verifiedCouponAffiliateLink('a',Date.parse('2027-01-02'),[row])).toBeNull();
});
