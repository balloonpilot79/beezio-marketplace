import { describe, expect, it } from 'vitest';
import { centralCalendarMonth, introductoryListingQuote, introductoryPhase, introductoryPlacementQuote } from '../src/utils/introductoryPromotion';
const ms = Date.parse;
describe('verified business introductory promotion (Central time)', ()=>{
  it.each([
    ['2027-01-01T05:59:59.999Z','upcoming'], ['2027-01-01T06:00:00.000Z','open'],
    ['2027-04-01T04:59:59.999Z','open'], ['2027-04-01T05:00:00.000Z','ended']
  ])('gates exact local start and end: %s', (s,phase)=>expect(introductoryPhase(ms(s))).toBe(phase));
  it.each([
    ['2027-02-01T05:59:59Z','2027-01'],['2027-02-01T06:00:00Z','2027-02'],
    ['2027-04-01T04:59:59Z','2027-03'],['2027-04-01T05:00:00Z','2027-04']
  ])('uses Central calendar month, including DST: %s',(s,month)=>expect(centralCalendarMonth(ms(s))).toBe(month));
  it('has no auto-charge for any tier or period; only verified owners receive intro allowance',()=>{
    for (const count of [0,5,6,25,26,1000]) {
      const normal = count<=5?0:count<=25?1500:2999;
      for(const s of ['2026-12-31T23:00:00Z','2027-04-01T05:00:00Z']) {
        expect(introductoryListingQuote(count,true,ms(s))).toEqual({freeCapacity:5,amountCents:normal,automaticCharge:false});
      }
      expect(introductoryListingQuote(count,false,ms('2027-02-01T06:00:00Z'))).toEqual({freeCapacity:5,amountCents:normal,automaticCharge:false});
      expect(introductoryListingQuote(count,true,ms('2027-02-01T06:00:00Z'))).toEqual({freeCapacity:25,amountCents:count<=25?0:2999,automaticCharge:false});
    }
  });
  const base = {now:ms('2027-02-01T06:00:00Z'),start:ms('2027-02-03T06:00:00Z'),verified:true,optedIn:true,available:true,placement:'daily_deal' as const,usage:[]};
  it('permits a single zero-cost grant of each kind, without charging when ineligible',()=>{
    expect(introductoryPlacementQuote(base)).toMatchObject({eligible:true,days:1,amountCents:0,automaticCharge:false});
    expect(introductoryPlacementQuote({...base,placement:'featured_business'})).toMatchObject({eligible:true,days:7,amountCents:0,automaticCharge:false});
    for(const input of [{verified:false},{optedIn:false},{available:false},{start:ms('2027-01-01T06:00:00Z')},{start:ms('2027-03-01T06:00:00Z')}]) {
      expect(introductoryPlacementQuote({...base,...input})).toMatchObject({eligible:false,amountCents:null,automaticCharge:false});
    }
  });
  it('keeps the two caps separate, denies duplicate reserved or used grants and never rolls unused grants forward',()=>{
    const used = [{month:'2027-02',placement:'daily_deal' as const,reservedOrUsed:true}];
    expect(introductoryPlacementQuote({...base,usage:used}).eligible).toBe(false);
    expect(introductoryPlacementQuote({...base,placement:'featured_business',usage:used}).eligible).toBe(true);
    expect(introductoryPlacementQuote({...base,usage:[{...used[0],month:'2027-01'}]}).eligible).toBe(true);
    expect(introductoryPlacementQuote({...base,usage:[{...used[0],reservedOrUsed:false}]}).eligible).toBe(true);
    expect(introductoryPlacementQuote({...base,now:ms('2027-03-31T05:00:00Z'),start:ms('2027-03-31T13:00:00Z')})).toMatchObject({eligible:false,amountCents:null});
    expect(introductoryPlacementQuote({...base,now:ms('2027-04-01T05:00:00Z'),start:ms('2027-04-03T06:00:00Z')})).toMatchObject({eligible:false,automaticCharge:false});
  });
});