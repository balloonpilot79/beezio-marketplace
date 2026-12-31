export const inquiryScopes = ['town', 'radius', 'state', 'national'] as const;
export type InquiryScope = typeof inquiryScopes[number];
export const inquiryStatuses = ['submitted', 'reviewing', 'closed'] as const;
export type InquiryStatus = typeof inquiryStatuses[number];
export const inquiryBudgets = ['undecided', 'under_50', '50_249', '250_999', '1000_plus'] as const;
export type InquiryBudget = typeof inquiryBudgets[number];
// Interest only; these keys cannot create, reserve or pay for an ad.
export const inquiryPackageDays = {daily_deal:1,daily_deal_week:7,featured_business:7,featured_business_month:30,monthly_business_plan:30} as const;
export type InquiryPackage = 'undecided' | keyof typeof inquiryPackageDays;
export const inquiryPackages = ['undecided', ...Object.keys(inquiryPackageDays)] as InquiryPackage[];
export const inquiryPackageLabels:Record<InquiryPackage,string> = {undecided:'Help me choose',daily_deal:'Daily Deal · 1 day',daily_deal_week:'Daily Deal · 7 days',featured_business:'Featured Business · 7 days',featured_business_month:'Featured Business · 30 days',monthly_business_plan:'Monthly package · 30 days'};
export const inquiryCadences = ['one_time','monthly_interest'] as const;
export type InquiryCadence = typeof inquiryCadences[number];
export const inquiryCadenceLabels:Record<InquiryCadence,string> = {one_time:'One-time promotion',monthly_interest:'Ask about recurring monthly promotion'};
export const packageLabel = (key?:InquiryPackage) => inquiryPackageLabels[key || 'undecided'];
export const cadenceLabel = (key?:InquiryCadence) => inquiryCadenceLabels[key || 'one_time'];
export const inquiryBudgetLabels: Record<InquiryBudget, string> = {
  undecided: 'Not sure yet', under_50: 'Under $50', '50_249': '$50–$249', '250_999': '$250–$999', '1000_plus': '$1,000+',
};
export const inquiryScopeLabels: Record<InquiryScope, string> = {town:'One town', radius:'Nearby towns (radius)', state:'One state', national:'Nationwide'};
export const inquiryStatusLabels: Record<InquiryStatus, string> = {submitted:'Received', reviewing:'Under review', closed:'Closed'};
export const inquiryStates = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
export const inquiryRadiusMiles = [10,25,50,100,150];
export const inquiryFields = 'id,business_name,website,scope,city,state,radius_miles,starts_on,ends_on,budget,notes,package_key,repeat_interest,status,created_at,updated_at';
export const inquiryId = (value:unknown): value is string => typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export const inquiryStatus = (value:unknown): value is InquiryStatus => typeof value==='string' && inquiryStatuses.includes(value as InquiryStatus);
export const inquiryTransition = (from:InquiryStatus,to:InquiryStatus) =>
  (from==='submitted' && (to==='reviewing'||to==='closed')) || (from==='reviewing' && to==='closed');
export function inquiryArea(row:{scope:InquiryScope;city:string|null;state:string|null;radius_miles:number|null}) {
  if(row.scope==='national') return 'Nationwide';
  if(row.scope==='state') return row.state || '';
  return [row.city,row.state].filter(Boolean).join(', ') + (row.scope==='radius' ? ' • '+row.radius_miles+' miles' : '');
}
const trimmed=(value:unknown)=> typeof value==='string'?value.trim():'';
const isoDay=(value:string)=> /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
export type InquiryDraft = {
  business_name:string; website:string|null; scope:InquiryScope; city:string|null; state:string|null; radius_miles:number|null;
  starts_on:string; ends_on:string; budget:InquiryBudget; notes:string; package_key:InquiryPackage; repeat_interest:InquiryCadence;
};
export type InquiryRecord = InquiryDraft & {id:string;status:InquiryStatus;created_at:string;updated_at:string;contact_email?:string};
export function validateInquiry(value:Record<string, unknown>, today=new Date().toISOString().slice(0,10)):InquiryDraft {
  const business_name=trimmed(value.business_name), website=trimmed(value.website), scope=trimmed(value.scope) as InquiryScope;
  const city=trimmed(value.city), state=trimmed(value.state).toUpperCase(), radius_miles=Number(value.radius_miles);
  const starts_on=trimmed(value.starts_on), ends_on=trimmed(value.ends_on), budget=trimmed(value.budget) as InquiryBudget, notes=trimmed(value.notes);
  const package_key=(value.package_key===undefined?'undecided':trimmed(value.package_key)) as InquiryPackage;
  const repeat_interest=(value.repeat_interest===undefined?'one_time':trimmed(value.repeat_interest)) as InquiryCadence;
  if(!inquiryPackages.includes(package_key))throw Error('Choose an advertising option.');
  if(!inquiryCadences.includes(repeat_interest))throw Error('Choose a promotion preference.');
  if(business_name.length<2||business_name.length>120) throw Error('Enter your business name (2–120 characters).');
  if(website){
    try { const url=new URL(website); if(website.length>240||!['https:','http:'].includes(url.protocol)||url.username||url.password||!url.hostname.includes('.')) throw Error(); }
    catch { throw Error('Enter a public website beginning with http:// or https://, or leave it blank.'); }
  }
  if(!inquiryScopes.includes(scope))throw Error('Choose a coverage area.');
  if(scope!=='national'&&!inquiryStates.includes(state))throw Error('Choose a US state.');
  if((scope==='town'||scope==='radius')&&(!city||city.length>80||!/^\p{L}[\p{L}\p{M} .’'-]*$/u.test(city)))throw Error('Enter your city or town.');
  if(scope==='radius'&&!inquiryRadiusMiles.includes(radius_miles))throw Error('Choose a nearby-town radius.');
  if(!isoDay(starts_on)||!isoDay(ends_on)||starts_on<today||ends_on<starts_on||Date.parse(ends_on)-Date.parse(starts_on)>89*86400000)
    throw Error('Choose dates starting today or later, for no more than 90 calendar days.');
  if(package_key!=='undecided'&&(Date.parse(ends_on)-Date.parse(starts_on))/86400000+1!==inquiryPackageDays[package_key])throw Error('Choose the dates for the selected promotion window.');
  if(!inquiryBudgets.includes(budget))throw Error('Choose an estimated total budget or Not sure yet.');
  if(notes.length>1000)throw Error('Keep additional details under 1,000 characters.');
  return {business_name,website:website||null,scope,city:scope==='town'||scope==='radius'?city:null,state:scope==='national'?null:state,
    radius_miles:scope==='radius'?radius_miles:null,starts_on,ends_on,budget,notes,package_key,repeat_interest};
}
