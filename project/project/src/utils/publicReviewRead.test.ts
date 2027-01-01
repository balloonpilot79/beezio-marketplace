import {expect,it,vi} from 'vitest';
import {publicReviewRead} from './publicReviewRead';
vi.mock('../lib/supabase',()=>({supabase:{}}));
import {isBeezioPlatformHost} from './customDomainRouter';
it('omits ambient cookies only for explicit preview public requests, without stripping any caller header',()=>{
 const opts={headers:{Authorization:'Bearer fixture'},signal:new AbortController().signal};
 expect(publicReviewRead(opts,false)).toBe(opts);
 expect(publicReviewRead(opts,true)).toEqual({...opts,credentials:'omit'});
});
it('recognizes only the actual immutable review host and no deceptive suffix',()=>{
 expect(isBeezioPlatformHost('1adb50f8.beezio-coupon-review.pages.dev',true)).toBe(true);
 expect(isBeezioPlatformHost('1adb50f8.beezio-coupon-review.pages.dev',false)).toBe(false);
 expect(isBeezioPlatformHost('beezio-coupon-review.pages.dev',true)).toBe(false);
 expect(isBeezioPlatformHost('1adb50f8.beezio-coupon-review.pages.dev.evil.test',true)).toBe(false);
 expect(isBeezioPlatformHost('beezio.co',false)).toBe(true);
});
