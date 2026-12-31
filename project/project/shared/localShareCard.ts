import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from './nationalGiveaway.ts';
import { escapeHtml, plainText, SEARCH_ORIGIN } from './searchMetadata.ts';
import { sharedProductId } from './productShareMetadata.ts';

export const localShareFacts = [
 'Become a Beezio promoter! Earn commissions on qualifying marketplace sales you refer.',
 'Own a business? Claim your free Beezio business page.',
 'Find local deals and explore businesses before you head out.',
 'Local businesses, come join us for FREE! Create your free store.',
 'Discover independently owned businesses and support your community.',
] as const;

const slug='[a-z0-9]+(?:-[a-z0-9]+)*';
const uuid='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const individual = new RegExp('^(?:/store/'+slug+'|/(?:events|deals)/'+uuid+'|/directory/[a-z]{2}/'+slug+'/(?:'+ '(?:node|way|relation)-[0-9]{1,20}|(?:events|deals)/'+slug+'))/?$','i');
export function supportedLocalShareUrl(value:string){
 try{
  const u=new URL(value,SEARCH_ORIGIN);
  return u.origin===SEARCH_ORIGIN&&u.pathname.length<=220&&(individual.test(u.pathname)||!!sharedProductId(u.pathname))&&!u.username&&!u.password;
 }catch{return false}
}
export function parseLocalShareVariant(value:unknown){
 return typeof value==='string'&&/^[0-4]$/.test(value)?Number(value):null;
}
export function localShareUrl(value:string,index:number){
 if(!supportedLocalShareUrl(value)||!Number.isInteger(index)||index<0||index>=localShareFacts.length)return value;
 const u=new URL(value,SEARCH_ORIGIN);
 u.searchParams.set('bzshare',String(index));u.searchParams.set('bzsv','5');u.hash='';
 return u.href;
}
export function localShareImageUrl(value:string,index:number){
 const u=new URL(value,SEARCH_ORIGIN);
 const productId=sharedProductId(u.pathname);
 const path=productId?'/product/'+productId:u.pathname.replace(/\/$/,'');
 const params=new URLSearchParams({path,variant:String(index),v:'5'});
 for(const key of ['category','page']){const v=u.searchParams.get(key);if(v&&/^[a-z0-9-]{1,30}$/.test(v))params.set(key,v)}
 return SEARCH_ORIGIN+'/.netlify/functions/local-share-card?'+params;
}
export type SocialVariant = {url:string;title:string;description:string;image:string;width:number;height:number};
export function localShareVariant(page:{canonical:string;title:string;description:string;image?:string|null},request:URL):SocialVariant|undefined{
 // Plain links pasted by Muse and other publishers must use the same card.
 // The renderer requests the original metadata via bzcard=1 to avoid recursion.
 if(request.searchParams.get('bzcard')==='1'||!supportedLocalShareUrl(page.canonical))return;
 const supplied=request.searchParams.get('bzshare');
 const variant=supplied===null?0:parseLocalShareVariant(supplied);
 if(variant===null)return;
 // Distinct, bounded public promotional variants avoid recycling the old cached Facebook card.
 // The actual HTML canonical remains the original listing, not a duplicate indexed URL.
 const productId=sharedProductId(new URL(page.canonical).pathname);
 // Retain the actual product storefront and referral parameters for shoppers.
 const url=localShareUrl(productId&&sharedProductId(request.pathname)===productId&&supportedLocalShareUrl(request.href)?request.href:page.canonical,variant);
 return {url,title:page.title,description:localShareFacts[variant]+' '+plainText(page.description).slice(0,140),image:localShareImageUrl(page.canonical,variant),width:1200,height:630};
}

// Extract only a single escaped value from HTML we received from the known Beezio route.
export function readLocalCardMeta(html:string,key:string){
 const tag=html.match(new RegExp('<meta\\s+property=["\']'+key.replace(/[.*+?^$\{\}()|[\]\\]/g,'\\$&')+'["\']\\s+content=["\']([^"\']*)["\'][^>]*>','i'));
 return (tag?.[1]||'').replace(/&(?:amp|quot|lt|gt|#39);/g,v=>({'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&#39;':"'"}[v]||v));
}
export const cleanCardText=(v:string,max:number)=>plainText(v).replace(/\p{C}/gu,'').slice(0,max);
export function safeOriginalCardPhoto(value:string, product=false){
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password)return;
  // Only approved first-party public media. No arbitrary host or redirect fetching.
  if(u.origin===SEARCH_ORIGIN&&/^\/(?:daytona-market|tourism|share|images|local|deal-art)\//.test(u.pathname))return u.href;
  if(u.origin==='https://jzciypbdqkuwrepbfipx.supabase.co'&&u.pathname.startsWith('/storage/v1/object/public/'))return u.href;
  // Exact public product-media origins/prefixes observed in Beezio's catalog.
  // Do not accept arbitrary domains, private buckets or redirected requests.
  if(product&&(
   (u.origin===SEARCH_ORIGIN&&/^\/(?:product-display|marebelle-western)\//.test(u.pathname))||
   (u.origin==='https://images.printify.com'&&u.pathname.startsWith('/mockup/'))||
   (u.origin==='https://s3.amazonaws.com'&&u.pathname.startsWith('/shineon-cdn-public/fulfillment/'))||
   (u.origin==='https://raw.githubusercontent.com'&&/^\/balloonpilot79\/beezio-marketplace\/[0-9a-f]{40}\/product-display\//.test(u.pathname))||
   (['https://6ac1b71c5a2b12ca34f0bb52--beezio-marketplace.netlify.app','https://6ac1bdb23020fc46140bf839--beezio-marketplace.netlify.app'].includes(u.origin)&&u.pathname.startsWith('/marebelle-western/'))
  ))return u.href;
 }catch{}
}
export function wrapCardText(value:string,max:number,lines:number){
 const words=value.trim().split(/\s+/);const out:string[]=[];let line='';
 for(const word of words){
  const w=word.length>max?word.slice(0,max-1)+'…':word;
  if(line&&line.length+w.length+1>max){out.push(line);line=w;if(out.length===lines)break;}
  else line+=(line?' ':'')+w;
 }
 if(out.length<lines&&line)out.push(line);
 if(out.length===lines&&out.join(' ').length<value.length-1)out[lines-1]=out[lines-1].replace(/…$/,'')+'…';
 return out;
}
export const SHARE_GIVEAWAY_END=Date.parse('2027-01-17T12:24:29.813262Z');
export function shareGiveawayOpen(now=Date.now()){
 return NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&now>=Date.parse('2026-12-18T12:24:29.813262Z')&&now<SHARE_GIVEAWAY_END;
}
export function cardTextSvg(title:string,description:string,variant:number,hasPhoto:boolean,credit:string='',listingLabel:string='',now=Date.now(),outline?:(v:string,x:number,y:number,size:number,weight:number,color:string,centered?:boolean,maxWidth?:number)=>string){
 const left=hasPhoto?650:65, width=hasPhoto?490:1060;
 const headline=cleanCardText(title.replace(/\s*\|\s*Beezio$/i,''),130);
 const titleSize=hasPhoto&&headline.length>44?32:40;
 const titleCap=hasPhoto?(titleSize===32?27:22):48;
 const headlineLines=wrapCardText(headline,titleCap,3);
 const labelY=Math.max(185,132+(headlineLines.length-1)*(titleSize+10)+38);
 const labelLines=wrapCardText(cleanCardText(listingLabel,110),hasPhoto?43:90,2);
 const bodyY=Math.max(280,labelLines.length?labelY+(labelLines.length-1)*27+37:labelY);
 const active=shareGiveawayOpen(now);
 const line=(v:string,x:number,y:number,size:number,weight:number,color:string)=>outline?outline(v,x,y,size,weight,color,false,x===10?600:1200-x-50):'<text x="'+x+'" y="'+y+'" font-family="DejaVu Sans, Arial, sans-serif" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'">'+escapeHtml(v)+'</text>';
 const render=(v:string,y:number,size:number,cap:number,count:number,weight:number,color:string)=>wrapCardText(v,cap,count).map((t,i)=>line(t,left,y+i*(size+10),size,weight,color)).join('');
 const centered=(v:string,y:number,size:number,weight:number,color:string)=>outline?outline(v,600,y,size,weight,color,true,1150):'<text x="600" y="'+y+'" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="'+size+'" font-weight="'+weight+'" fill="'+color+'">'+escapeHtml(v)+'</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect x="'+(hasPhoto?620:0)+'" width="'+(hasPhoto?580:1200)+'" height="630" fill="#12283e"/><rect x="'+left+'" y="35" width="'+width+'" height="43" rx="9" fill="#ffce40"/>'+line('BEEZIO DIRECTORY & MARKETPLACE',left+15,65,22,800,'#12283e')+
 render(headline,132,titleSize,titleCap,3,800,'#ffffff')+
 labelLines.map((label,i)=>line(label,left,labelY+i*27,20,700,'#ffce40')).join('')+
 render(cleanCardText(description,160),bodyY,19,hasPhoto?44:90,bodyY>312?1:2,400,'#d5e7ef')+
 '<rect x="'+left+'" y="363" width="'+width+'" height="155" rx="16" fill="#ffce40"/>'+
 wrapCardText(localShareFacts[variant],hasPhoto?31:70,4).map((t,i)=>line(t,left+19,402+i*31,24,700,'#12283e')).join('')+
 (credit&&hasPhoto?'<rect y="504" width="620" height="26" fill="#12283e"/>'+line(cleanCardText(credit,95),10,522,12,500,'#fff'):'')+
 '<rect x="0" y="530" width="1200" height="100" fill="#ffce40"/>'+
 centered(active?'Enter on Beezio for a chance to win a $25 gift card of your choice!':'Shop Local, Sell Everywhere',565,25,800,'#12283e')+
 centered(active?'Ends Jan 17, 6:24 AM CT • Free entry & rules: beezio.co/giveaways • No posting required':'Explore local businesses, events and deals at beezio.co',599,19,600,'#12283e')+
 '</svg>';
}
