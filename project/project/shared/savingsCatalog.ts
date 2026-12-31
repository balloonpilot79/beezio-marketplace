import discoveredNational from './nationalDiscoveredOffers.json' with {type:'json'};
import refreshedNational from './nationalSavingsFreshness.json' with {type:'json'};
import chainPresence from './couponChainPresence.json' with {type:'json'};
import restaurantReports from './reportedRestaurantSavings.json' with {type:'json'};
// One source catalog for every US town. No per-town copies, coupon images or database rows.
// A finder is a link to live source data, never a stored price or an asserted local offer.
export type SavingsCategory = 'Fuel' | 'Food' | 'Shopping' | 'Entertainment' | 'Things to do';
export type SavingsEntry = {
  id: string; merchant: string; title: string; category: SavingsCategory;
  kind: 'finder' | 'offer' | 'program' | 'reported-code' | 'reported-offer' | 'official-code'; url: string; terms: string; checked: string;
  placementScope?:'directory-match'|'national-check'; brandKey?:string; reportSource?:string; codes?:string[]; startsAt?:string; states?: readonly string[]; expires?: string; reviewBy?: string; photoKey?: string; secondary?: { label: string; url: string }[];
};
// Stable keys match compact directory snapshot evidence rather than hand-written town lists.
export const savingsBrandAliases: Record<string,string[]> = {
  caseys:['caseys','caseys general store'], pilot:['pilot travel center','pilot flying j','flying j','pilot'], loves:['loves','loves travel stop','loves travel stops','loves country store'],
  amc:['amc theatres','amc theater','amc classic','amc dine in','amc'], cinemark:['cinemark'], regal:['regal cinemas','regal cinema','regal'], target:['target','super target'], dominos:['dominos','dominos pizza'],
  mcdonalds:['mcdonalds'], subway:['subway'], 'burger king':['burger king'], 'taco bell':['taco bell'], arbys:['arbys'], popeyes:['popeyes','popeyes louisiana kitchen'], 'panda express':['panda express'],
  'hardees':['hardees'], 'jack in the box':['jack in the box'], kfc:['kfc','kentucky fried chicken'], wingstop:['wingstop'], 'chick fil a':['chick fil a'], 'pizza hut':['pizza hut'], 'papa johns':['papa johns','papa johns pizza'], 'little caesars':['little caesars','little caesars pizza'], fazolis:['fazolis'], 'jimmy johns':['jimmy johns'], 'jersey mikes':['jersey mikes','jersey mikes subs'], chipotle:['chipotle','chipotle mexican grill'], 'panera bread':['panera bread'], dunkin:['dunkin','dunkin donuts'], 'dairy queen':['dairy queen','dairy queen grill and chill'], ihop:['ihop','international house of pancakes'], dennys:['dennys'], 'red lobster':['red lobster'], 'outback steakhouse':['outback steakhouse'], 'cracker barrel':['cracker barrel','cracker barrel old country store'],
  'taco johns':['taco johns'], 'texas roadhouse':['texas roadhouse'], applebees:['applebees','applebees grill and bar'], chilis:['chilis','chilis grill and bar'], 'olive garden':['olive garden'], wendys:['wendys'], 'buffalo wild wings':['buffalo wild wings'], pancheros:['pancheros','pancheros mexican grill'], shell:['shell'], 'hy vee':['hy vee','hyvee'],
};
export function savingsMerchantKey(merchant:string) {
  const key=merchant.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]/g,' ').trim().replace(/\s+/g,' ');
  return key==='pilot flying j'?'pilot':key==='amc theatres'?'amc':key;
}
export function isSavingsBrand(value:unknown):value is string {
  return typeof value==='string'&&Object.prototype.hasOwnProperty.call(savingsBrandAliases,value);
}
export function directoryBrandEvidence(state:string|undefined,city:string,now=Date.now()) {
  const key=(state||'').toLowerCase()+'/'+city.toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const rows=chainPresence.towns as Record<string,{brands?:unknown[];observedAt?:string;sourceFetchedAt?:string}>;
  const row=rows[key],observed=Date.parse(row?.observedAt||''),fetched=Date.parse(row?.sourceFetchedAt||'');
  if(!(observed<=now&&now<observed+14*86400_000&&fetched<=now&&now<fetched+90*86400_000))return [];
  return Array.isArray(row?.brands)?row.brands.filter(isSavingsBrand):[];
}
export const CASEYS_STATES = ['AL','AR','FL','IA','IL','IN','KS','KY','MI','MN','MO','ND','NE','OH','OK','SD','TN','TX','WI'] as const;
// Official 2026 annual report state footprint; presence in a state does not prove presence in a town.
const checked = '2026-12-21';
export const savingsCatalog: readonly SavingsEntry[] = [
  ...(restaurantReports as SavingsEntry[]),
  ...(discoveredNational as SavingsEntry[]),
  // Real current public benefits with no published calendar expiry are programs,
  // not fabricated dated vouchers. Review-by is Beezio's freshness gate.
  // Shopper-reported codes, corroborated by multiple public coupon reports; never label as store verified.
  // Store presence gates local display. All expire conservatively at the reported December cutoff.
  {id:'subway-reported-fl699',merchant:'Subway',title:'Footlong from $6.99',category:'Food',kind:'reported-code',url:'https://www.subway.com/en-us/menunutrition/menu',terms:'Reported online/Sub Club codes: FL699 ($6.99), FL799 ($7.99), FL899 ($8.99). Prices and participation vary by restaurant. Confirm discount in your cart before payment. Reported through Dec 31, 2026.',checked:'2026-12-30',expires:'2027-01-01T05:00:00Z',photoKey:'subway'},
  {id:'subway-reported-fl1299',merchant:'Subway',title:'Two Footlongs from $12.99',category:'Food',kind:'reported-code',url:'https://www.subway.com/en-us/menunutrition/menu',terms:'Reported online/Sub Club codes: FL1299 ($12.99), FL1399 ($13.99), FL1699 ($16.99). Prices and participating locations vary. Confirm discount before paying. Reported through Dec 31, 2026.',checked:'2026-12-30',expires:'2027-01-01T05:00:00Z',photoKey:'subway'},
  {id:'subway-reported-meal999',merchant:'Subway',title:'Footlong meal for $9.99',category:'Food',kind:'reported-code',url:'https://www.subway.com/en-us/menunutrition/menu',terms:'Reported Sub Club online code MEAL999; qualifying Footlong, chips or cookie and drink. Other regional codes may vary. Confirm your cart discount before payment. Reported through Dec 31, 2026.',checked:'2026-12-30',expires:'2027-01-01T05:00:00Z',photoKey:'subway'},
  {id:'mcd-fries',merchant:'McDonald’s',title:'Free medium fries with $1 purchase',category:'Food',kind:'offer',url:'https://www.mcdonalds.com/us/en-us/deals.html',terms:'Once weekly through March 31, 2027 in the app with Rewards opt-in at participating locations. Check the chosen restaurant; no McDelivery.',checked:'2026-12-30',expires:'2027-04-01T04:00:00Z',photoKey:'mcd-fries'},
  {id:'mcd-breakfast',merchant:'McDonald’s',title:'$2 breakfast sandwich',category:'Food',kind:'offer',url:'https://www.mcdonalds.com/us/en-us/deals.html',terms:'One eligible breakfast sandwich once weekly in app through March 31, 2027; participating locations. Excludes tax and delivery.',checked:'2026-12-30',expires:'2027-04-01T04:00:00Z',photoKey:'mcd-breakfast'},
  {id:'arbys-dec-fries',merchant:'Arby’s',title:'Any-size fries for $1',category:'Food',kind:'offer',url:'https://www.arbys.com/',terms:'One eligible order per week during December through Loaded Rewards in the app or online at participating restaurants; check your selected location and account.',checked:'2026-12-30',expires:'2027-01-01T05:00:00Z'},
  {id:'tacobell-quesarito-welcome',merchant:'Taco Bell',title:'Free Quesarito for eligible new Rewards members',category:'Food',kind:'offer',url:'https://www.tacobell.com/newsroom/calm-taco-bell-guided-meditation',terms:'Eligible new app Rewards members, participating U.S. locations, while supplies last. Redeem before the welcome offer ends January 6; account and app terms apply.',checked:'2026-12-30',expires:'2027-01-06T05:00:00Z'},
  {id:'texas-road-house-welcome',merchant:'Texas Roadhouse',title:'Free appetizer for new VIP Club members',category:'Food',kind:'program',url:'https://www.texasroadhouse.com/vip-club',terms:'Join the VIP Club and select your restaurant. Welcome offer normally arrives within 48 hours; confirm the actual email terms and participating restaurant.',checked:'2026-12-30',reviewBy:'2027-01-06T06:00:00Z'},
  {id:'applebees-welcome',merchant:'Applebee’s',title:'Free appetizer on your next qualifying order',category:'Food',kind:'program',url:'https://www.applebees.com/en/offers',terms:'New Club Applebee’s members; check the issued offer, purchase conditions and participating restaurant. Not an unconditional coupon.',checked:'2026-12-30',reviewBy:'2027-01-06T06:00:00Z'},
  {id:'pancheros-rewards',merchant:'Pancheros',title:'Find current Burritos with Benefits offers',category:'Food',kind:'finder',url:'https://pancheros.com/rewards/',terms:'Rewards points and app-only offers; choose your participating location. No particular coupon is guaranteed.',checked:'2026-12-30'},
  {id:'shell-aarp',merchant:'Shell',title:'50¢/gal off first fill for new linked AARP members',category:'Fuel',kind:'program',url:'https://www.shell.us/rewards-and-savings/fuel-rewards/everyday-offers.html',terms:'New Fuel Rewards members linking eligible AARP membership; up to 20 gallons, participating Shell stations. Check eligibility; subsequent eligible savings differ.',checked:'2026-12-30',reviewBy:'2027-01-06T06:00:00Z',photoKey:'fuel'},
  {id:'subway-rewards-join', merchant:'Subway', title:'250 bonus points for joining Sub Club', category:'Food',kind:'program',url:'https://www.subway.com/en-us/rewards',terms:'New members; check current rewards terms. App offers depend on selected restaurants and account eligibility.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z',photoKey:'subway'},
  {id:'panda-rewards',merchant:'Panda Express',title:'Check current Panda Rewards offers',category:'Food',kind:'finder',url:'https://www.pandaexpress.com/rewards',terms:'Choose your restaurant and check current account offers before ordering.',checked:'2026-12-29',photoKey:'panda'},
  {id:'bk-offers',merchant:'Burger King',title:'Find current Burger King deals',category:'Food',kind:'finder',url:'https://www.bk.com/offers',terms:'Select your restaurant and check eligible offers; prices and app rewards vary.',checked:'2026-12-29',photoKey:'burger-king'},
  {id:'popeyes-welcome',merchant:'Popeyes',title:'Free chicken on a first order of $10+',category:'Food',kind:'program',url:'https://www.popeyes.com/offers/b21849a7-2900-412a-8028-ad9b2730b840',terms:'Rewards members making a first eligible order at participating U.S. restaurants. Choose an eligible sandwich, chicken, tenders or wings. Taxes and fees excluded; one per account.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z',photoKey:'popeyes'},
  {id:'chilis-3-for-me',merchant:'Chili’s',title:'3 For Me meals from $10.99',category:'Food',kind:'program',url:'https://www.chilis.com/3-for-me',terms:'Check your restaurant for current price, available menu selections and terms; not a dated coupon.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z'},
  {id:'texas-roadhouse-vip',merchant:'Texas Roadhouse',title:'Check local VIP Club offers',category:'Food',kind:'finder',url:'https://www.texasroadhouse.com/vip-club?InputSource=Web',terms:'Select the restaurant and check its own current offers. No individual coupon is promised.',checked:'2026-12-29',photoKey:'texas-roadhouse'},
  {id:'applebees-offers',merchant:'Applebee’s',title:'Check current offers',category:'Food',kind:'finder',url:'https://www.applebees.com/en/offers',terms:'Offers may vary by restaurant and account; confirm the current terms.',checked:'2026-12-29'},
  {id:'wendys-offers',merchant:'Wendy’s',title:'View current app coupons',category:'Food',kind:'finder',url:'https://www.wendys.com/offers-coupons',terms:'Choose your participating restaurant. Account and mobile offer eligibility vary.',checked:'2026-12-29'},
  {id:'taco-bell-offers',merchant:'Taco Bell',title:'Find current Taco Bell coupons',category:'Food',kind:'finder',url:'https://www.tacobell.com/offers-and-deals',terms:'Select your location; mobile and rewards restrictions may apply.',checked:'2026-12-29'},
  {id:'taco-johns-welcome',merchant:'Taco John’s',title:'Free medium Potato Olés® for new members',category:'Food',kind:'program',url:'https://tacojohns.com/rewards/',terms:'New TJ Rewards members; participating locations only, excluding Love’s Travel Stops. Check app reward expiration.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z'},
  {id:'arbys-offers',merchant:'Arby’s',title:'View current Loaded Rewards deals',category:'Food',kind:'finder',url:'https://www.arbys.com/',terms:'Check weekly offers in your account and selected restaurant.',checked:'2026-12-29'},
  {id:'olive-garden-takehome',merchant:'Olive Garden',title:'$6 take-home entrée with an entrée purchase',category:'Food',kind:'program',url:'https://www.olivegarden.com/specials',terms:'Purchase an eligible entrée; take-home chilled classic. Confirm current availability and restaurant terms.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z'},
  {id:'bww-boneless',merchant:'Buffalo Wild Wings',title:'Thursday buy one, get one boneless wings',category:'Food',kind:'program',url:'https://www.buffalowildwings.com/bogo-days/',terms:'Participating restaurants; equal or lesser value, limited time; confirm order channel and exceptions.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z'},
  {id:'loves-gas-program',merchant:'Love’s',title:'10¢ off every gallon of gasoline',category:'Fuel',kind:'program',url:'https://www.loves.com/gasdiscount',terms:'Use the Love’s app to scan or enter your phone number at eligible locations. Check participating stations; no merchant end date published.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z',photoKey:'fuel',secondary:[{label:'Find locations',url:'https://www.loves.com/en/location'}]},
  {id:'pilot-gas-program',merchant:'Pilot / Flying J',title:'10¢ off per gallon with monthly app offer',category:'Fuel',kind:'program',url:'https://pilotcompany.com/auto-and-rv-rewards',terms:'Claim the monthly offer in the app before filling up with gas or auto diesel. Verify terms and participating station.',checked:'2026-12-29',reviewBy:'2027-01-07T06:00:00Z',photoKey:'fuel',secondary:[{label:'Find locations & prices',url:'https://pilotcompany.com/locations/search'}]},

  { id:'fuel-prices', merchant:'GasBuddy', title:'Compare reported gas prices', category:'Fuel', kind:'finder',
    url:'https://www.gasbuddy.com/', terms:'Enter your city or ZIP and compare nearby reported prices. Confirm the price at the pump.', checked,
    secondary:[{label:'Pilot fuel prices',url:'https://pilotcompany.com/locations/search'},{label:'Love’s fuel prices',url:'https://www.loves.com/en/location'}] },
  { id:'caseys-pizza', merchant:'Casey’s', title:'40% off pizza on Saturdays', category:'Food', kind:'offer',
    url:'https://investor.caseys.com/news-releases/news-release-details/college-football-back-caseys-breakfast-pizza-returns-official',photoKey:'caseys',
    terms:'Use TOUCHDOWN on Saturdays through January 2, 2027, at eligible stores. Check the merchant for terms and availability.', states:CASEYS_STATES,
    expires:'2027-01-03T06:00:00Z', checked, secondary:[{label:'Find a Casey’s',url:'https://www.caseys.com/locations'}] },
  { id:'caseys-locator', merchant:'Casey’s', title:'Find pizza, store offers and fuel prices', category:'Food', kind:'finder',
    url:'https://www.caseys.com/locations', terms:'Choose a nearby Casey’s to see its menu and posted fuel prices, where available.', states:CASEYS_STATES, checked },
  { id:'dominos-deals', merchant:'Domino’s', title:'Find current pizza coupons', category:'Food', kind:'finder',
    url:'https://www.dominos.com/deals', terms:'Select a participating restaurant for current local prices, coupons and terms.', checked },
  { id:'target-weekly', merchant:'Target', title:'Browse the weekly ad', category:'Shopping', kind:'finder',
    url:'https://www.target.com/weeklyad', terms:'Choose your store by city or ZIP. Ads, prices and availability vary by store.', checked },
  { id:'amc-offers', merchant:'AMC Theatres', title:'Check movie ticket discounts', category:'Entertainment', kind:'finder',
    url:'https://www.amctheatres.com/offers', terms:'Check participating theatres, current promotions, membership requirements and exclusions.', checked },
  { id:'cinemark-offers', merchant:'Cinemark', title:'Find current movie ticket discounts', category:'Entertainment', kind:'finder', url:'https://www.cinemark.com/discounts', terms:'Check participating theaters and current ticket deals. Restrictions and holiday exclusions apply.', checked },
  { id:'regal-offers', merchant:'Regal', title:'Find movie and concession offers', category:'Entertainment', kind:'finder', url:'https://www.regmovies.com/promotions', terms:'See current promotions and participating theater or rewards program terms.', checked },
  { id:'recreation', merchant:'Recreation.gov', title:'Explore parks, activities and experiences', category:'Things to do', kind:'finder',
    url:'https://www.recreation.gov/', terms:'Search by ZIP or destination for nearby public lands, activities and reservations. Some have fees.', checked },
  { id:'pilot-fuel', merchant:'Pilot / Flying J', title:'Check current fuel rewards', category:'Fuel', kind:'finder',
    url:'https://pilotcompany.com/auto-and-rv-rewards', terms:'See app offers and eligibility. Check nearby participating locations before traveling.', checked,
    secondary:[{label:'Find locations & prices',url:'https://pilotcompany.com/locations/search'}] },
  { id:'loves-fuel', merchant:'Love’s', title:'Check current fuel discounts', category:'Fuel', kind:'finder',
    url:'https://www.loves.com/gasdiscount', terms:'See current app discounts and eligibility at participating locations.', checked,
    secondary:[{label:'Find locations & prices',url:'https://www.loves.com/en/location'}] },
];
export function currentSavings(state?: string, now = Date.now(), allRegions = false) {
  const refresh=refreshedNational.offers as Record<string,{url:string;title:string;terms:string;expires?:string|null;verifiedAt:string}>;
  return savingsCatalog.filter(entry=>{
    const evidence=refresh[entry.id], base=Date.parse(entry.checked+'T00:00:00Z');
    const verified= evidence && evidence.url===entry.url && evidence.title===entry.title && evidence.terms===entry.terms && (evidence.expires||undefined)===entry.expires && ['offer','program','official-code'].includes(entry.kind) ? Date.parse(evidence.verifiedAt):NaN;
    const checked=Number.isFinite(verified)&&verified>=base&&verified<=now?verified:base;
    const review=checked>base?checked+14*86400_000:Date.parse(entry.reviewBy||'');
    return now>=Date.parse(entry.startsAt||entry.checked+'T00:00:00Z') && (entry.kind==='finder'||now<checked+14*86400_000) &&
      (!entry.expires||now<Date.parse(entry.expires)) && ((!entry.reviewBy&&checked===base)||now<review) &&
      (!entry.states||allRegions||entry.states.includes((state||'').toUpperCase()));
  });
}

// Rank offers by immediately understandable value, not invented savings.
// Price-only menu deals never count as a stated dollar discount.
function statedMinimum(entry:Pick<SavingsEntry,'title'|'terms'>) {
  const text=entry.title+' '+entry.terms;
  const match=text.match(/\$\s*(\d+(?:\.\d{1,2})?)\s*\+\s*(?:purchase|order|spend)?|\b(?:purchase|order|spend)\s+(?:of\s+)?\$\s*(\d+(?:\.\d{1,2})?)\s*(?:or more|minimum)?|\bwith\s+\$\s*(\d+(?:\.\d{1,2})?)\s*(?:purchase|order)/i);
  return match?Number(match[1]||match[2]||match[3]):undefined;
}
export function savingsValueRank(entry:Pick<SavingsEntry,'title'|'terms'|'kind'|'category'>) {
  if(entry.kind==='finder')return 100;
  const title=entry.title.toLowerCase();
  const minimum=statedMinimum(entry);
  const amount=title.match(/\$\s*(\d+(?:\.\d{1,2})?)\s*off|save\s+\$\s*(\d+(?:\.\d{1,2})?)/i);
  const amountOff=amount?Number(amount[1]||amount[2]):0;
  const price=title.match(/\$\s*(\d+(?:\.\d{1,2})?)/);
  let rank=9;
  if(amountOff>=5)rank=0;
  else if(amountOff>0)rank=2;
  else if(/\b(?:free|bogo|buy one,?\s+get one)\b/.test(title))rank=1;
  else if(/\d+\s*¢(?:\/gal)?\s+off/.test(title))rank=4;
  else if(/%/.test(title))rank=7;
  else if(price&&Number(price[1])<=10)rank=3;
  else if(price)rank=5;
  if(minimum!==undefined)rank+=minimum>=50?8:minimum>30?4:minimum>10?1:0;
  if(/\b(?:new (?:\w+\s+){0,3}members?|first (?:online )?order|welcome offer)\b/i.test(entry.title+' '+entry.terms))rank+=.5;
  if(entry.kind.startsWith('reported-'))rank+=.75;
  return rank;
}
export function savingsQuickFacts(entry:Pick<SavingsEntry,'title'|'terms'|'kind'|'expires'>) {
  const facts:string[]=[];
  const text=entry.title+' '+entry.terms;
  const minimum=statedMinimum(entry);
  if(minimum!==undefined&&minimum>0)facts.push(' Independent offers remain above these.
// Verified city-specific station sources are stored as lightweight links, not copied listings.
const verifiedFuelLocations: Record<string, { label: string; url: string }[]> = {
  'IA:ottumwa': [{label:'Casey’s · W 2nd St prices',url:'https://www.caseys.com/general-store/ia-ottumwa/1603-w-2nd-st/2208'},{label:'Casey’s · W Mary St prices',url:'https://www.caseys.com/general-store/ia-ottumwa/504-w-mary-st/1886'}],
  'IA:des moines': [{label:'Casey’s · E Army Post Rd prices',url:'https://www.caseys.com/general-store/ia-desmoines/2150-e-army-post-rd/2244'},{label:'Casey’s · NW 66 Ave prices',url:'https://www.caseys.com/general-store/ia-desmoines/2541-nw-66-ave/1901'}],
  'IA:cedar rapids': [{label:'Pilot · Earhart Ln prices',url:'https://pilotcompany.com/locations/us/ia/cedar-rapids/8950-earhart-ln-sw'}],
  'IA:williams': [{label:'Flying J · 220th St prices',url:'https://pilotcompany.com/locations/us/ia/williams/3040-220th-st'}],
};
export function townSavings(state: string | undefined, localDealCount: number, now = Date.now(), city = '', brands?: readonly string[]) {
  const available = currentSavings(state, now);
  const limit = Math.max(8, available.length);
  const localBrands = new Set([...(brands || []).filter(isSavingsBrand),...directoryBrandEvidence(state,city,now)]);
  const knownCity = (state || '').toUpperCase()+':'+city.trim().toLowerCase();
  if (knownCity==='IA:ottumwa') for (const brand of ['mcdonalds','subway','caseys','taco johns','hy vee','arbys','taco bell']) localBrands.add(brand);
  const knownCaseys = (verifiedFuelLocations[knownCity] || []).some(link => link.label.startsWith('Casey'));
  const caseysEligible = knownCaseys || localBrands.has('caseys');
  const verifiedLocalPrograms = available.filter(x => x.kind !== 'finder' && localBrands.has(x.brandKey || savingsMerchantKey(x.merchant)));
  const selected: SavingsEntry[] = [
    (localBrands.has('loves') && available.find(x=>x.id==='loves-gas-program')) || (localBrands.has('pilot') && available.find(x=>x.id==='pilot-gas-program')) || available.find(x => x.id === 'fuel-prices'),
    (caseysEligible && (available.find(x => x.id === 'caseys-pizza') || available.find(x => x.id === 'caseys-locator'))) || (localBrands.has('popeyes') && available.find(x => x.id === 'popeyes-welcome')) || (localBrands.has('dominos') && available.find(x=>x.id==='dominos-deals')),
    ...verifiedLocalPrograms,
    (localBrands.has('subway') && available.find(x => x.id === 'subway-rewards-join')) || (localBrands.has('target') && available.find(x=>x.id==='target-weekly')),
    available.find(x => x.id === (localBrands.has('cinemark') ? 'cinemark-offers' : localBrands.has('regal') ? 'regal-offers' : localBrands.has('amc') ? 'amc-offers' : 'recreation')),
  ].filter((x): x is SavingsEntry => Boolean(x)).map(entry=>entry.kind!=='finder'?{...entry,placementScope:'directory-match' as const}:entry);
  // Keep genuine national offers visible when there is no local evidence. Never
  // imply a local branch exists or honors the deal; guests select a store first.
  if(localDealCount===0&&!selected.some(x=>x.kind!=='finder')){
    const official=available.filter(x=>['offer','program','official-code'].includes(x.kind)&&(x.category==='Food'||x.category==='Fuel'||x.category==='Shopping'));
    const ranked=[...official].sort((a,b)=>Number(Boolean(b.photoKey))-Number(Boolean(a.photoKey))||savingsValueRank(a)-savingsValueRank(b));
    const brandsSeen=new Set<string>();
    const fallback=ranked.filter(entry=>{const key=entry.brandKey||savingsMerchantKey(entry.merchant);if(brandsSeen.has(key))return false;brandsSeen.add(key);return true;}).slice(0,6);
    selected.unshift(...fallback.map(entry=>({...entry,placementScope:'national-check' as const,terms:entry.terms+' Local branch and participation are not verified; select your location directly with the merchant.'})));
  }
  const nearby = verifiedFuelLocations[knownCity] || [];
  const chainRewards = [localBrands.has('pilot') ? {label:'Pilot rewards offers',url:'https://pilotcompany.com/auto-and-rv-rewards'} : null,localBrands.has('loves') ? {label:'Love’s fuel discounts',url:'https://www.loves.com/gasdiscount'} : null].filter((link): link is {label:string;url:string} => Boolean(link));
  return [...new Map(selected.map(x=>[x.id,x])).values()].slice(0, limit).map(entry => entry.id === 'fuel-prices' ? {...entry, secondary:[...nearby,...chainRewards,...(entry.secondary || [])]} : entry);
}
+Number(minimum.toFixed(2))+' minimum');
  if(/\bapp[- ]only\b/i.test(text))facts.push('App only');
  else if(/\b(?:in (?:the )?app|mobile app|app offer|app order)\b/i.test(text))facts.push('App offer');
  if(/\b(?:first (?:online )?order|new (?:\w+\s+){0,3}members?|welcome offer)\b/i.test(text))facts.push('New member / first-order eligibility');
  if(entry.expires&&Number.isFinite(Date.parse(entry.expires))){
    const day=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'America/Chicago'}).format(Date.parse(entry.expires)-1);
    facts.push((entry.kind.startsWith('reported-')?'Reported end ':'Ends ')+day);
  }
  return facts;
}

// Four categories, never four copies of the same merchant. Independent offers remain above these.
// Verified city-specific station sources are stored as lightweight links, not copied listings.
const verifiedFuelLocations: Record<string, { label: string; url: string }[]> = {
  'IA:ottumwa': [{label:'Casey’s · W 2nd St prices',url:'https://www.caseys.com/general-store/ia-ottumwa/1603-w-2nd-st/2208'},{label:'Casey’s · W Mary St prices',url:'https://www.caseys.com/general-store/ia-ottumwa/504-w-mary-st/1886'}],
  'IA:des moines': [{label:'Casey’s · E Army Post Rd prices',url:'https://www.caseys.com/general-store/ia-desmoines/2150-e-army-post-rd/2244'},{label:'Casey’s · NW 66 Ave prices',url:'https://www.caseys.com/general-store/ia-desmoines/2541-nw-66-ave/1901'}],
  'IA:cedar rapids': [{label:'Pilot · Earhart Ln prices',url:'https://pilotcompany.com/locations/us/ia/cedar-rapids/8950-earhart-ln-sw'}],
  'IA:williams': [{label:'Flying J · 220th St prices',url:'https://pilotcompany.com/locations/us/ia/williams/3040-220th-st'}],
};
export function townSavings(state: string | undefined, localDealCount: number, now = Date.now(), city = '', brands?: readonly string[]) {
  const available = currentSavings(state, now);
  const limit = Math.max(8, available.length);
  const localBrands = new Set([...(brands || []).filter(isSavingsBrand),...directoryBrandEvidence(state,city,now)]);
  const knownCity = (state || '').toUpperCase()+':'+city.trim().toLowerCase();
  if (knownCity==='IA:ottumwa') for (const brand of ['mcdonalds','subway','caseys','taco johns','hy vee','arbys','taco bell']) localBrands.add(brand);
  const knownCaseys = (verifiedFuelLocations[knownCity] || []).some(link => link.label.startsWith('Casey'));
  const caseysEligible = knownCaseys || localBrands.has('caseys');
  const verifiedLocalPrograms = available.filter(x => x.kind !== 'finder' && localBrands.has(x.brandKey || savingsMerchantKey(x.merchant)));
  const selected: SavingsEntry[] = [
    (localBrands.has('loves') && available.find(x=>x.id==='loves-gas-program')) || (localBrands.has('pilot') && available.find(x=>x.id==='pilot-gas-program')) || available.find(x => x.id === 'fuel-prices'),
    (caseysEligible && (available.find(x => x.id === 'caseys-pizza') || available.find(x => x.id === 'caseys-locator'))) || (localBrands.has('popeyes') && available.find(x => x.id === 'popeyes-welcome')) || (localBrands.has('dominos') && available.find(x=>x.id==='dominos-deals')),
    ...verifiedLocalPrograms,
    (localBrands.has('subway') && available.find(x => x.id === 'subway-rewards-join')) || (localBrands.has('target') && available.find(x=>x.id==='target-weekly')),
    available.find(x => x.id === (localBrands.has('cinemark') ? 'cinemark-offers' : localBrands.has('regal') ? 'regal-offers' : localBrands.has('amc') ? 'amc-offers' : 'recreation')),
  ].filter((x): x is SavingsEntry => Boolean(x)).map(entry=>entry.kind!=='finder'?{...entry,placementScope:'directory-match' as const}:entry);
  // Keep genuine national offers visible when there is no local evidence. Never
  // imply a local branch exists or honors the deal; guests select a store first.
  if(localDealCount===0&&!selected.some(x=>x.kind!=='finder')){
    const official=available.filter(x=>['offer','program','official-code'].includes(x.kind)&&(x.category==='Food'||x.category==='Fuel'||x.category==='Shopping'));
    const ranked=[...official].sort((a,b)=>Number(Boolean(b.photoKey))-Number(Boolean(a.photoKey))||Number(a.kind==='program')-Number(b.kind==='program'));
    const brandsSeen=new Set<string>();
    const fallback=ranked.filter(entry=>{const key=entry.brandKey||savingsMerchantKey(entry.merchant);if(brandsSeen.has(key))return false;brandsSeen.add(key);return true;}).slice(0,6);
    selected.unshift(...fallback.map(entry=>({...entry,placementScope:'national-check' as const,terms:entry.terms+' Local branch and participation are not verified; select your location directly with the merchant.'})));
  }
  const nearby = verifiedFuelLocations[knownCity] || [];
  const chainRewards = [localBrands.has('pilot') ? {label:'Pilot rewards offers',url:'https://pilotcompany.com/auto-and-rv-rewards'} : null,localBrands.has('loves') ? {label:'Love’s fuel discounts',url:'https://www.loves.com/gasdiscount'} : null].filter((link): link is {label:string;url:string} => Boolean(link));
  return [...new Map(selected.map(x=>[x.id,x])).values()].slice(0, limit).map(entry => entry.id === 'fuel-prices' ? {...entry, secondary:[...nearby,...chainRewards,...(entry.secondary || [])]} : entry);
}
