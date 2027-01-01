import {describe,it,expect} from 'vitest';
import {validateInquiry,inquiryTransition,inquiryId,inquiryArea} from './advertisingInquiry';
const base={business_name:'Example Ice Cream',website:'https://example.com',scope:'radius',city:'Ottumwa',state:'ia',radius_miles:'25',starts_on:'2027-01-02',ends_on:'2027-01-10',budget:'undecided',notes:'A private request'};
const today='2027-01-01';
describe('non-binding advertiser inquiry',()=>{
  it('validates exact town and strips unrelated sensitive/financial fields',()=>{
    const result=validateInquiry({...base,owner_user_id:'spoof',charged:true,status:'closed',paypal:'untrusted'},today);
    expect(result).toEqual({...base,state:'IA',radius_miles:25,package_key:'undecided',repeat_interest:'one_time'});
    expect(inquiryArea(result)).toBe('Ottumwa, IA • 25 miles');
  });
  it('national and state inquiries discard hidden location fields',()=>{
    expect(validateInquiry({...base,scope:'national'},today)).toMatchObject({city:null,state:null,radius_miles:null});
    expect(validateInquiry({...base,scope:'state'},today)).toMatchObject({city:null,state:'IA',radius_miles:null});
  });
  it('rejects fake geography, invalid dates, excessive dates, injected links and unknown budget',()=>{
    for(const patch of [{state:'ZZ'},{scope:'planet'},{city:'http://fake.com'},{radius_miles:1000},{starts_on:'2026-12-31'},{ends_on:'2027-05-02'},{ends_on:'2027-02-31'},{website:'javascript:alert(1)'},{website:'https://user:pass@example.com'},{budget:'paid'}])
      expect(()=>validateInquiry({...base,...patch},today)).toThrow();
  });
  it('keeps package and repeat preference non-binding and enforces window',()=>{
    const result=validateInquiry({...base,scope:'town',package_key:'daily_deal_week',repeat_interest:'monthly_interest',ends_on:'2027-01-08',price_cents:1,charge_now:true,auto_renew:true},today);
    expect(result).toMatchObject({package_key:'daily_deal_week',repeat_interest:'monthly_interest'});
    expect(result).not.toHaveProperty('price_cents'); expect(result).not.toHaveProperty('charge_now'); expect(result).not.toHaveProperty('auto_renew');
    for(const patch of [{package_key:'fake'},{repeat_interest:'auto_renew'},{package_key:'daily_deal'}])expect(()=>validateInquiry({...base,...patch},today)).toThrow();
  });
  it('permits only review/closed transitions, not publishing or reopening',()=>{
    expect(inquiryTransition('submitted','reviewing')).toBe(true);
    expect(inquiryTransition('reviewing','closed')).toBe(true);
    expect(inquiryTransition('closed','reviewing')).toBe(false);
    expect(inquiryTransition('reviewing','submitted')).toBe(false);
    expect(inquiryId('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(inquiryId('not-a-uuid')).toBe(false);
  });
});
