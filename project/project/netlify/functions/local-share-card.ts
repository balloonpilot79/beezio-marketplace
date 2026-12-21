import type {Handler} from '@netlify/functions';
import {shareOutline} from './_assets/shareOutline';
import {SEARCH_ORIGIN,DEFAULT_PUBLIC_SHARE_IMAGE} from '../../shared/searchMetadata';
import {supportedLocalShareUrl,parseLocalShareVariant,readLocalCardMeta,safeOriginalCardPhoto,cardTextSvg,SHARE_GIVEAWAY_END,shareGiveawayOpen} from '../../shared/localShareCard';

const MAX_PHOTO=6*1024*1024;
async function boundedBytes(response:Response,max:number){
 if(!response.ok||Number(response.headers.get('content-length')||'0')>max)throw Error('Media unavailable');
 const reader=response.body?.getReader();if(!reader)throw Error('No body');
 const chunks:Uint8Array[]=[];let count=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(value){count+=value.byteLength;if(count>max)throw Error('Media too large');chunks.push(value)}}}
 finally{await reader.cancel().catch(()=>undefined)}
 return Buffer.concat(chunks);
}
export async function renderLocalShareCard(title:string,description:string,variant:number,photo?:Buffer,credit='',listingLabel=''){
 const {default:sharp}=await import('sharp');
 let raster:Buffer|undefined;
 try{if(photo)raster=await sharp(photo,{limitInputPixels:16000000,failOn:'error'}).rotate().resize(620,credit?504:530,{fit:'contain',background:'#e7f0f5'}).jpeg({quality:86}).toBuffer()}catch{}
 const svg=Buffer.from(cardTextSvg(title,description,variant,!!raster,credit,listingLabel,Date.now(),shareOutline));
 const layers=[...(raster?[{input:raster,left:0,top:0}]:[]),{input:svg,left:0,top:0}];
 return sharp({create:{width:1200,height:630,channels:3,background:'#12283e'}}).composite(layers).jpeg({quality:86}).toBuffer();
}
export const handler:Handler=async event=>{
 if(event.httpMethod!=='GET'&&event.httpMethod!=='HEAD')return {statusCode:405,body:''};
 const q=event.queryStringParameters||{},path=q.path||'',variant=parseLocalShareVariant(q.variant);
 if(variant===null||!path.startsWith('/')||path.includes('?')||path.includes('#')||path.includes('//')||!supportedLocalShareUrl(SEARCH_ORIGIN+path))return {statusCode:400,body:'Invalid share card'};
 try{
  // Read the unmodified canonical page. Its server-rendered metadata is the authoritative public listing.
  const base=new URL(SEARCH_ORIGIN+path);for(const key of ['category','page']){const v=q[key];if(v&&/^[a-z0-9-]{1,30}$/.test(v))base.searchParams.set(key,v)}
  base.searchParams.set('bzcard','1');
  const page=await fetch(base,{redirect:'error',signal:AbortSignal.timeout(7500),headers:{Accept:'text/html'}});
  // An expired or removed public listing is not a transient renderer failure.
  if(page.status===404||page.status===410)return {statusCode:page.status,headers:{'Cache-Control':'no-store'},body:'Listing unavailable'};
  const html=(await boundedBytes(page,1500000)).toString('utf8');
  const title=readLocalCardMeta(html,'og:title');
  const listingLabel=readLocalCardMeta(html,'beezio:listing-label');
  const description=readLocalCardMeta(html,'og:description');
  const canonical=readLocalCardMeta(html,'og:url');
  if(!title||/unavailable|not listed/i.test(title)||!supportedLocalShareUrl(canonical)||new URL(canonical).pathname.replace(/\/$/,'')!==base.pathname.replace(/\/$/,''))return {statusCode:404,body:'Listing unavailable'};
  const product=/^\/product\/[0-9a-f-]{36}\/?$/i.test(base.pathname);
  const original=safeOriginalCardPhoto(readLocalCardMeta(html,'og:image'),product);
  const figcaption=/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i.exec(html)?.[1]?.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()||'';
  let photo:Buffer|undefined;
  if(original&&original!==DEFAULT_PUBLIC_SHARE_IMAGE){
   try{const response=await fetch(original,{redirect:'error',signal:AbortSignal.timeout(5000)});
    if(/^image\/(?:jpeg|png|webp)/i.test(response.headers.get('content-type')||''))photo=await boundedBytes(response,MAX_PHOTO);
   }catch{}
  }
  const credit=figcaption|| (original?.includes('/daytona-market/events/main-street-pier')?'Photo: Gamweb · Public domain':original?.includes('/daytona-market/events/rolex-24')?'Photo: 350z33 · CC BY-SA 4.0':original?.includes('/daytona-market/events/granada-bridge')?'Photo: Ebyabe · CC BY-SA 3.0':'');
  if(!product&&original?.startsWith(SEARCH_ORIGIN+'/')&&!credit)photo=undefined;
  const bytes=await renderLocalShareCard(title,description,variant,photo,credit,listingLabel);
  // The launch prize banner must stop being served at the announced close.
  const now=Date.now(), remaining=shareGiveawayOpen(now)?Math.max(0,Math.floor((SHARE_GIVEAWAY_END-now)/1000)):86400;
  const browserTtl=Math.min(photo?3600:120,remaining),cdnTtl=Math.min(photo?86400:300,remaining);
  return {statusCode:200,isBase64Encoded:true,headers:{'Content-Type':'image/jpeg','Cache-Control':'public,max-age='+browserTtl,'Netlify-CDN-Cache-Control':'public,s-maxage='+cdnTtl,'X-Content-Type-Options':'nosniff','Content-Length':String(bytes.length)},body:event.httpMethod==='HEAD'?'':bytes.toString('base64')};
 }catch{return {statusCode:503,headers:{'Cache-Control':'no-store'},body:'Share card temporarily unavailable'};}
};
