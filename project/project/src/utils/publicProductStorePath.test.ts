import {describe,it,expect} from 'vitest';
import {publicProductStorePath} from './publicProductStorePath';
describe('seller storefront links',()=>{
 it('prefers catalog projected product-specific merchant over account business default',()=>{expect(publicProductStorePath({storefront_slug:'brand-store',business_page_slug:'account-store'})).toBe('/store/brand-store');expect(publicProductStorePath({business_page_slug:'local-shop'})).toBe('/store/local-shop')});
 it('never invents a storefront for a standalone or unsafe route',()=>{expect(publicProductStorePath({storefront_slug:'known',local_listing_standalone:true})).toBeNull();expect(publicProductStorePath({storefront_slug:'https://untrusted.example'})).toBeNull();expect(publicProductStorePath({})).toBeNull()});
});
