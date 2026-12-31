import {townDirectDeals} from './townDirectDeals';
import {SEARCH_ORIGIN} from './searchMetadata';
export const couponSellerMessages=[
 'Sell your products on Beezio. Open a free storefront.',
 'Make quilts, baskets or crafts? Give your creations a free online home.',
 'Independent seller? Let shoppers discover your own store.',
 'Own a Main Street shop? Bring your products to Beezio for free.',
 'Shop local. Sell everywhere. Reach beyond your own town.',
 'Every Main Street. One marketplace. Connect your business with Beezio.',
] as const;
export const couponShareFooter='Check Beezio daily for fresh deals and local savings.';
export function couponSharePlan(state:string,city:string,now=Date.now(),requestedId?:string){
 const page=townDirectDeals(state,city,now);if(!page)return null;
 // Exclude unspecified or unlicensed imagery and do not repurpose an expired deal.
 const options=page.deals.filter(d=>d.photo?.url?.startsWith('/')&&d.photo.source&&d.photo.credit&&d.photo.licenseLabel);
 if(!options.length)return null;
 const day=Math.floor(now/86400000),seed=[...city].reduce((a,c)=>a+c.charCodeAt(0),0);
 const deal=requestedId?options.find(d=>d.id===requestedId):options[(day+seed)%options.length];if(!deal)return null;
 const message=couponSellerMessages[(day+seed)%couponSellerMessages.length];
 return {deal,title:deal.offer,merchant:deal.merchant,town:page.area.city+', '+page.area.state,photo:deal.photo!,message,footer:couponShareFooter,url:SEARCH_ORIGIN+deal.sharePath,caption:deal.merchant+' • '+deal.offer+' in '+page.area.city+', '+page.area.state+'. Check terms and availability. '+message+' '+couponShareFooter,approvalRequired:true as const};
}
