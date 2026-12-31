import { describe, expect, it } from 'vitest';
import { couponMerchantKey, couponMerchantOptions } from './couponMerchants';

describe('coupon merchant selection', () => {
  it('groups only matching merchant names without combining separate brands', () => {
    expect(couponMerchantOptions([{ merchant: "Casey’s" }, { merchant: "  CASEY'S " }, { merchant: 'Subway' }, { merchant: 'Subway Express' }])).toEqual([
      { key: "casey's", label: 'Casey’s', count: 2 }, { key: 'subway', label: 'Subway', count: 1 }, { key: 'subway express', label: 'Subway Express', count: 1 },
    ]);
    expect(couponMerchantKey('  Burger   King ')).toBe('burger king');
  });
});
