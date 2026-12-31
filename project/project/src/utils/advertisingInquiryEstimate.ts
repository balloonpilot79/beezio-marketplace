import {launchPromotionRates,formatLaunchDollars} from './approvedLaunchRates';
import {type InquiryPackage,type InquiryScope,inquiryPackageDays} from '../../shared/advertisingInquiry';
// UI reference only: never goes to payment, pricing acceptance or billing.
export function referenceRate(packageKey:InquiryPackage, scope:InquiryScope) {
  const option=launchPromotionRates.find(rate=>rate.key===packageKey);
  if(!option)return 'Choose an option or ask Beezio for guidance.';
  if(scope!=='town')return 'A wider-area quote is required. No wider-area price has been set here.';
  return formatLaunchDollars(option.cents)+' proposed single-town rate · '+option.termLabel+' (not an invoice)';
}
export function preferredEndDay(start:string,packageKey:InquiryPackage) {
  if(!start||packageKey==='undecided'||!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start)))return '';
  const d=new Date(start);
  if(d.toISOString().slice(0,10)!==start)return '';
  d.setUTCDate(d.getUTCDate()+inquiryPackageDays[packageKey]-1);
  return d.toISOString().slice(0,10);
}
