import { describe, expect, it } from 'vitest';
import { launchPromotionRates, launchListingRate } from '../src/utils/approvedLaunchRates';
import { businessIndustries, businessSetupContinuation, businessSetupSignupPath } from '../src/utils/businessSetup';
import { draftPriceCents, draftScope, draftMarket, activeListingSlots, listingSlotQuote } from '../src/utils/pricingDrafts';
describe('Main Street business setup and draft prices', () => {
  it.each(businessIndustries.map(x => [x.id, x.intent]))('preserves the %s setup path', (id, intent) => {
    const url = new URL(businessSetupSignupPath(id as any, 'example-code'), 'https://beezio.co');
    expect(url.searchParams.get('intent')).toBe(intent);
    expect(url.searchParams.get('recruit')).toBe('example-code');
    expect(businessSetupContinuation(url.searchParams.get('next'))).toBe('/store-builder?industry=' + id);
  });
  it.each(['https://example.com','//example.com','/store-builder?industry=evil','/store-builder?industry=retail&next=evil','/store-builder?industry=retail#wrong'])('rejects unsigned destinations %s', value => expect(businessSetupContinuation(value)).toBeNull());
  it('distinguishes missing, waived and higher/lower dollar prices', () => {
    expect(draftPriceCents('')).toBeNull(); expect(draftPriceCents('0')).toBe(0);
    expect(draftPriceCents('1.25')).toBe(125); expect(draftPriceCents('25.99')).toBe(2599);
  });
  it.each(['-1','1.001','NaN','1e4','1000000.01'])('rejects invalid amount %s', v => expect(() => draftPriceCents(v)).toThrow());
  it('normalizes state and town without affecting other markets', () => {
    expect(draftMarket(' Ottumwa ', 'Iowa')).toMatchObject({scope_key:'town:IA:ottumwa',market_city:'ottumwa',market_state:'IA'});
    expect(draftMarket('Miami','FL').scope_key).toBe('town:FL:miami');
    expect(()=>draftMarket('Ottumwa','ZZ')).toThrow();
  });
  it('limits an individual sample to a single owner and expiration', () => {
    const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    expect(draftScope('', '')).toEqual({scope_key:'all',target_owner_id:null,valid_until:null});
    expect(draftScope(id, '2099-12-31')).toEqual({scope_key:id,target_owner_id:id,valid_until:'2099-12-31'});
    expect(() => draftScope(id, '')).toThrow(); expect(() => draftScope('sample@example.com','2099-12-31')).toThrow();
  });
});

it('reuses the five free active slots and bills one monthly tier', () => {
  const active = {moderation:'approved', availability:'available', expires_at:'2099-01-01'};
  const inventory = Array.from({length:6},()=>({...active}));
  expect(activeListingSlots(inventory)).toBe(6);
  expect(listingSlotQuote(6)).toMatchObject({freeUsed:5, paid:1, tier:'up_to_25', amountCents:1500});
  inventory[0].availability='sold';
  expect(listingSlotQuote(activeListingSlots(inventory))).toMatchObject({paid:0,tier:'free',amountCents:0});
  inventory[1].expires_at='2000-01-01';
  expect(listingSlotQuote(activeListingSlots(inventory))).toMatchObject({freeAvailable:1,paid:0});
  expect(listingSlotQuote(7,null)).toMatchObject({paid:2,amountCents:null});
  expect(listingSlotQuote(7,0)).toMatchObject({paid:2,amountCents:0});
  expect(listingSlotQuote(26,1500,null)).toMatchObject({tier:'unlimited',amountCents:null});
  expect(listingSlotQuote(26,1500,0)).toMatchObject({tier:'unlimited',amountCents:0});
});

it('preserves promotion rates and sets fixed monthly listing tiers with free reuse', () => {
  expect(launchPromotionRates.map(r=>r.cents)).toEqual([500,2000,1500,3900,4900]);
  expect(launchPromotionRates.map(r=>r.days)).toEqual([1,7,7,30,30]);
  expect(launchListingRate).toEqual({freeActiveSlots:5,maxStandardActiveSlots:25,standardMonthlyCents:1500,unlimitedMonthlyCents:2999,billingPeriod:'month'});
  for (const count of [0,1,5]) expect(listingSlotQuote(count).amountCents).toBe(0);
  for (const count of [6,12,25]) expect(listingSlotQuote(count).amountCents).toBe(1500);
  for (const count of [26,55,10000]) expect(listingSlotQuote(count).amountCents).toBe(2999);
  for (const count of [-1,1.2,NaN,Infinity]) expect(()=>listingSlotQuote(count)).toThrow();
  expect(()=>listingSlotQuote(6,-1,2999)).toThrow();
  expect(()=>listingSlotQuote(26,1500,2.99)).toThrow();
});
