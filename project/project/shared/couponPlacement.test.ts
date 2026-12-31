import { describe, expect, it } from 'vitest';
import { couponPlacement } from './couponPlacement';
describe('offer-first town placement',()=>{
 it('keeps everyday savings in Daily Deals',()=>{for(const kind of ['fuel','restaurant','grocery','retail','On Beezio',undefined]) expect(couponPlacement(kind)).toBe('daily')});
 it('puts destination deals into their matching sections',()=>{for(const kind of ['attraction','Things to do','tourism']) expect(couponPlacement(kind)).toBe('attractions');for(const kind of ['lodging','motel','Hotel']) expect(couponPlacement(kind)).toBe('lodging')});
});
