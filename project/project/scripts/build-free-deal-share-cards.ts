import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { townIndividualDealSitemapUrls, townDirectDeals } from '../shared/townDirectDeals';
import { currentSavings, scheduledNationalShareOffers } from '../shared/savingsCatalog';
import { currentNationalCoupons } from '../shared/legacyNationalCoupons.js';
import { chainDealVisual, nationalCouponArt, reviewedDealPhoto } from '../src/utils/reviewedDealPhoto';
import { nationalTravelSpecials } from '../src/utils/townSpecials';
import { mergeCampaigns } from '../shared/corporateCampaigns';
import { corporateCouponFeed } from '../shared/corporateCouponPolicy';
import feed from '../public/data/local-specials.json';
import {DEAL_SHARE_PHOTO,dealCardAsset,dealShareSvg} from '../shared/dealShareCards';

type Entry={url:string;title:string;merchant:string;terms:string;location:string;photo?:{url:string;credit?:string;licenseLabel?:string;identity?:boolean;brandMark?:boolean;brandSign?:boolean}|null};
const now=Date.now();
const cards=new Map<string,Entry>();
const add=(entry:Entry)=>{const target=dealCardAsset(entry.url);if(target)cards.set(target,entry);};
for(const url of townIndividualDealSitemapUrls(now)){
 const parts=new URL(url).pathname.split('/');
 const page=townDirectDeals(parts[2],parts[3],now);const deal=page?.deals.find(d=>d.id===parts[5]);
 if(page&&deal)add({url,title:deal.offer,merchant:deal.merchant,terms:[deal.sub,deal.terms].filter(Boolean).join(' · '),location:page.area.city+', '+page.area.state,photo:deal.photo});
}
for(const offer of currentNationalCoupons(now))add({url:'/national-deals?coupon='+offer.id,title:offer.offer,merchant:offer.merchant,terms:offer.terms,location:'National • Participating locations',photo:nationalCouponArt(offer.id)});
for(const offer of currentSavings(undefined,now,true).filter(o=>o.kind!=='finder'))add({url:'/national-deals?coupon='+offer.id,title:offer.title,merchant:offer.merchant,terms:offer.terms,location:offer.states?'Regional • Participating locations':'National • Participating locations',photo:chainDealVisual(offer.merchant,offer.photoKey)});
for(const offer of nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(feed)),now))add({url:'/national-deals?coupon='+offer.id,title:offer.title,merchant:offer.merchant,terms:[offer.availabilityLabel,offer.description].filter(Boolean).join(' · '),location:offer.destination.city+', '+offer.destination.state,photo:reviewedDealPhoto({id:offer.id,offer:offer.title})});
// Keep the public manifest limited to current deals. Future assets are prebuilt
// for the deterministic share path only; no early route, sitemap or UI link.
const activeTargets=[...cards.keys()].sort();
for(const offer of scheduledNationalShareOffers(now)){
 const begins=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium'}).format(Date.parse(offer.startsAt!));
 add({url:'/national-deals?coupon='+offer.id,title:offer.title,merchant:offer.merchant,terms:'Available from '+begins+' · '+offer.terms,location:offer.states?'Regional • Participating locations':'National • Participating locations',photo:chainDealVisual(offer.merchant,offer.photoKey)});
}
if(cards.size>5000)throw Error('Share image count exceeds free-hosting budget');
for(const [target,entry] of cards){
 let photo:Buffer|undefined;
 if(entry.photo?.url.startsWith('/')&&!entry.photo.url.includes('..') && entry.photo.credit){
  try {const original=await readFile(path.join('dist',entry.photo.url));photo=await sharp(original,{limitInputPixels:16000000}).resize(DEAL_SHARE_PHOTO.width,DEAL_SHARE_PHOTO.height,{fit:'contain',background:entry.photo?.brandMark?'#fff':'#fff8ec'}).jpeg({quality:83}).toBuffer();}catch{}
 }
 const svg=Buffer.from(dealShareSvg({...entry,hasPhoto:Boolean(photo),credit:[entry.photo?.credit,entry.photo?.licenseLabel].filter(Boolean).join(' · '),representative:!entry.photo?.identity,brandMark:entry.photo?.brandMark,brandSign:entry.photo?.brandSign}));
 const output=path.join('dist',target);
 await mkdir(path.dirname(output),{recursive:true});
 await sharp({create:{width:1200,height:630,channels:3,background:'#172c43'}}).composite([...(photo?[{input:photo,left:DEAL_SHARE_PHOTO.left,top:DEAL_SHARE_PHOTO.top}]:[]),{input:svg,left:0,top:0}]).jpeg({quality:82}).toFile(output);
}
await writeFile('dist/share/daily/manifest.json',JSON.stringify(activeTargets));
console.log('Built',cards.size,'specific daily deal share images;',cards.size-activeTargets.length,'scheduled assets not listed early; no runtime image-generation charges.');
