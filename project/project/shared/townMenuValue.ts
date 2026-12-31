import metroCoverage from './menuMetroCoverage.json' with {type:'json'};
import registry from './corporateMenuCampaigns.json' with { type:'json' };
// Location-specific advertised menu deals, not coupon codes or guaranteed prices.
// reviewBy is our freshness deadline, never an invented merchant expiration.
export type MenuValue = { id:string; city:string; state:string; merchant:string; title:string; terms:string; url:string; checkedAt:string; reviewBy:string; address:string; photoKey?:string; nearbyMiles?:number };
type MenuLocation={city:string;state:string;slug:string;address:string;url:string;sourceUrl:string;checkedAt:string;reviewBy:string;enabled:boolean};
export const menuCampaignRegistry=registry;
export const tacoJohnLocations:MenuLocation[]=registry.campaigns.find(c=>c.id==='taco-johns-menu')!.locations;
export const subwayLocations:MenuLocation[]=registry.campaigns.find(c=>c.id==='subway-menu-of-day')!.locations;
const tacoJohnMenu = [
 [3,'Beef crispy taco with tortilla chips and nacho cheese.'],
 [5,'Beef crispy taco, bean burrito, chips and nacho cheese, and small fountain drink.'],
 [7,'Beef crispy and softshell tacos, beef nacho crunch burrito, chips and nacho cheese, small drink.'],
 [9,'Beef crispy taco, stuffed grilled taco, combination burrito, chips and nacho cheese, small drink.'],
] as const;
export function expandTacoJohnMenu(locations=tacoJohnLocations):MenuValue[]{
 return locations.filter(x=>x.enabled===true&&new URL(x.url).hostname==='locations.tacojohns.com').flatMap(x=>tacoJohnMenu.map(([price,terms])=>({
  id:x.slug+'-taco-johns-menu-'+price,city:x.city,state:x.state,merchant:'Taco John’s',title:'$'+price+' menu deal',terms:terms+' The restaurant’s published menu does not give a coupon end date. Verify price and availability when ordering; upgrades cost extra.',url:x.url,checkedAt:x.checkedAt,reviewBy:x.reviewBy,address:x.address
 })));
}
// One shared menu definition and independently reviewed locations.
export function expandSubwayMenu(locations=subwayLocations):MenuValue[]{
 return locations.filter(x=>{
  try{const u=new URL(x.url);return x.enabled&&u.hostname==='restaurants.subway.com'&&u.protocol==='https:'&&!u.username&&!u.password&&u.pathname.startsWith('/united-states/'+x.state.toLowerCase()+'/'+x.slug+'/')&&x.url===x.sourceUrl}catch{return false}
 }).map(x=>({
 id:x.slug+'-subway-menu-of-day',city:x.city,state:x.state,merchant:'Subway',title:'$6.99 Meal of the Day — check today’s menu',
 terms:'The official '+x.address+' location page advertises the $6.99 Meal of the Day menu category. Select that restaurant to confirm today’s item and checkout price. No merchant expiration published.',
 url:x.url,checkedAt:x.checkedAt,reviewBy:x.reviewBy,address:x.address,photoKey:'subway'
 }));
}
export function expandMenuCampaignRegistry(input=registry):MenuValue[]{
 return input.campaigns.filter(c=>c.enabled===true).flatMap(c=>c.id==='taco-johns-menu'?expandTacoJohnMenu(c.locations):c.id==='subway-menu-of-day'?expandSubwayMenu(c.locations):[]);
}
export const menuValues:readonly MenuValue[]=expandMenuCampaignRegistry();
const townKey=(state:string,city:string)=>state.toLowerCase()+'/'+city.toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export function currentTownMenuValues(area:{city:string; state:string},now=Date.now()){
 const target=townKey(area.state,area.city);
 const live=menuValues.filter(x=>x.state===area.state.toUpperCase()&&now>=Date.parse(x.checkedAt)&&now<Math.min(Date.parse(x.reviewBy),Date.parse(x.checkedAt)+14*86400_000));
 const exact=live.filter(x=>townKey(x.state,x.city)===target);
 const result=new Map(exact.map(x=>[x.merchant+'|'+x.title,x]));
 const blocked=new Set(registry.campaigns.filter(c=>c.locations.some(l=>townKey(l.state,l.city)===target&&l.enabled!==true)).map(c=>c.merchant));
 const origins=metroCoverage.origins as Record<string,Record<string,number>>;
 const nearby=live.flatMap(item=>{
   const distance=origins[townKey(item.state,item.city)]?.[target];
   // Real, explicitly identified destination branch; not a promise of acceptance in the target city.
   return typeof distance==='number'&&distance<=metroCoverage.radiusMiles&&!blocked.has(item.merchant)?[{...item,nearbyMiles:distance,terms:item.terms+' Nearby in '+item.city+', '+item.state+' (approximate city-to-city distance: '+distance+' mi; not driving distance).'}]:[];
 }).sort((a,b)=>a.nearbyMiles-b.nearbyMiles||a.id.localeCompare(b.id));
 for(const item of nearby){const key=item.merchant+'|'+item.title;if(!result.has(key))result.set(key,item);}
 return [...result.values()];
}
