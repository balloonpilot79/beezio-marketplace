import {describe,it,expect} from 'vitest';
import {launchPromotionRates} from './approvedLaunchRates';
import {inquiryPackageDays} from '../../shared/advertisingInquiry';
import {preferredEndDay,referenceRate} from './advertisingInquiryEstimate';
describe('non-binding advertising reference',()=>{
  it('matches each existing approved rate duration without creating a new price',()=>{
    for(const rate of launchPromotionRates){
      expect(inquiryPackageDays[rate.key]).toBe(rate.days);
      expect(referenceRate(rate.key,'town')).toContain('not an invoice');
      for(const scope of ['radius','state','national'] as const)expect(referenceRate(rate.key,scope)).not.toContain('$');
    }
  });
  it('handles inclusive windows across months/year and leap days',()=>{
    expect(preferredEndDay('2026-12-31','daily_deal')).toBe('2026-12-31');
    expect(preferredEndDay('2026-12-31','daily_deal_week')).toBe('2027-01-06');
    expect(preferredEndDay('2028-02-10','monthly_business_plan')).toBe('2028-03-10');
    expect(preferredEndDay('2027-02-31','daily_deal')).toBe('');
    expect(preferredEndDay('2027-01-01','undecided')).toBe('');
  });
});
