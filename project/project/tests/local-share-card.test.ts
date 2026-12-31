import {describe,it,expect,vi,afterEach} from 'vitest';
import sharp from 'sharp';
import {shareOutline} from '../netlify/functions/_assets/shareOutline';
import productEdge from '../netlify/edge-functions/product-share';
import storeEdge from '../netlify/edge-functions/store-search';
import townEdge from '../netlify/edge-functions/town-search';
import activityEdge from '../netlify/edge-functions/business-activity-share';
import {handler,renderLocalShareCard} from '../netlify/functions/local-share-card';
import {localShareImageUrl,localShareUrl,localShareFacts,readLocalCardMeta,cardTextSvg,safeOriginalCardPhoto} from '../shared/localShareCard';
const id='468307c8-71ce-4d9a-8e8f-1b5073b74a43',url='https://beezio.co/events/'+id;
const img='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/product-images/event.jpg';
const template='<html><head></head><body><div id="root"></div></body></html>';
const context={next:async()=>new Response(template,{headers:{'content-type':'text/html'}})};
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});
describe('crawler-safe rotating promotional card',()=>{
 it('adds distinct bounded OG previews without changing canonical event SEO',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({activity:{id,title:'Jingle Bell Bash',city:'Ottumwa',state:'IA',venue:'Christian’s Ice Cream',description:'Christmas event',image_url:img}}))));
  for(let i=0;i<5;i++){
   const response=await activityEdge(new Request(localShareUrl(url,i)),context);const html=await response!.text();
   expect(html).toContain('rel="canonical" href="'+url+'"');
   expect(readLocalCardMeta(html,'og:url')).toBe(localShareUrl(url,i));
   expect(readLocalCardMeta(html,'og:image')).toBe(localShareImageUrl(url,i));
   expect(readLocalCardMeta(html,'og:description')).toContain(localShareFacts[i]);
   expect(readLocalCardMeta(html,'og:image:width')).toBe('1200');
   expect(readLocalCardMeta(html,'og:site_name')).toBe('Beezio Directory & Marketplace');
   expect(readLocalCardMeta(html,'beezio:listing-label')).toBe('At: Christian’s Ice Cream');
   expect(readLocalCardMeta(html,'og:image:type')).toBe('image/jpeg');
  }
  expect(localShareUrl('https://evil.example/events/'+id,0)).toContain('evil.example');
  expect(localShareUrl(url,25)).toBe(url);
 });
 it('plain event and deal URLs expose precisely the same first variant as the share button',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-18T20:04:00Z'));
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({activity:{id,title:'Jingle Bell Bash',city:'Ottumwa',state:'IA',venue:'Christian’s Ice Cream',description:'Christmas event',image_url:img}}))));
  for(const [edge,path] of [[activityEdge,url],[townEdge,'https://beezio.co/directory/fl/orlando/deals/orlando-cold-stone-2027']] as const){
   const direct=await (await edge(new Request(path),context))!.text();
   const button=await (await edge(new Request(localShareUrl(path,0)),context))!.text();
   expect(readLocalCardMeta(direct,'og:image')).toBe(readLocalCardMeta(button,'og:image'));
   expect(readLocalCardMeta(direct,'og:image')).toBe(localShareImageUrl(path,0));
   expect(readLocalCardMeta(direct,'og:description')).toBe(readLocalCardMeta(button,'og:description'));
  }
 });
 it('public product, direct storefront product and all variants preserve seller, photo and referral link',async()=>{
  const p='https://beezio.co/product/'+id;
  const product={title:'Horse shirt',description:'Cotton shirt',seller_name:'MareBelle',images:[img],price:29.99};
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({ok:true,product}))));
  for(let i=0;i<5;i++){
   const route='https://beezio.co/store/marebelle/product/'+id+'?ref=abc&code=xyz';
   const html=await (await productEdge(new Request(localShareUrl(route,i)),context))!.text();
   expect(readLocalCardMeta(html,'og:image')).toBe(localShareImageUrl(p,i));
   expect(readLocalCardMeta(html,'og:url')).toBe(localShareUrl(route,i));
   expect(readLocalCardMeta(html,'beezio:listing-label')).toBe('Sold by: MareBelle');
   expect(readLocalCardMeta(html,'og:description')).toContain(localShareFacts[i]);
   expect(html).toContain('rel="canonical" href="'+p+'"');
  }
  const direct=await (await productEdge(new Request(p),context))!.text();
  expect(readLocalCardMeta(direct,'og:image')).toBe(localShareImageUrl(p,0));
  const raw=await (await productEdge(new Request(p+'?bzcard=1'),context))!.text();
  expect(readLocalCardMeta(raw,'og:image')).toBe(img);
  expect(readLocalCardMeta(raw,'og:url')).toBe(p);
  expect(safeOriginalCardPhoto('https://images.printify.com/mockup/a.jpg',true)).toBeTruthy();
  expect(safeOriginalCardPhoto('https://images.printify.com/mockup/a.jpg')).toBeUndefined();
  expect(safeOriginalCardPhoto('https://127.0.0.1/secret',true)).toBeUndefined();
  // Use a JSON response for an unavailable catalog item.
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({ok:false}),{status:404})));
  expect((await productEdge(new Request(p),context))?.status).toBe(404);
 });
 it('product card reads original metadata, photo bytes and renders the standard JPEG without recursion',async()=>{
  const p='https://beezio.co/product/'+id;
  const photo=await sharp({create:{width:120,height:100,channels:3,background:'#ffcc33'}}).jpeg().toBuffer();
  const f=vi.fn(async(u:string|URL)=>{
   const x=new URL(String(u));
   if(x.pathname==='/api/public/product/get')return new Response(JSON.stringify({ok:true,product:{id,title:'Test product',seller_name:'Independent merchant',description:'Product detail',images:[img]}}));
   if(x.href===img)return new Response(photo,{headers:{'content-type':'image/jpeg'}});
   if(x.href===p+'?bzcard=1')return (await productEdge(new Request(x),context))!;
   throw Error('Unexpected URL');
  });
  vi.stubGlobal('fetch',f);
  const r=await (handler as any)({httpMethod:'GET',queryStringParameters:{path:'/product/'+id,variant:'4'}},{},()=>{});
  expect(r.statusCode).toBe(200);
  expect(await sharp(Buffer.from(r.body,'base64')).metadata()).toMatchObject({format:'jpeg',width:1200,height:630});
  expect(f.mock.calls.map(c=>String(c[0]))).toContain(img);
 });
 it('direct merchant storefront links use the same card as the share button',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(u:URL)=>u.pathname.includes('public-stores')?new Response(JSON.stringify({ok:true,stores:[{slug:'christiansicecream',name:'Christian’s Ice Cream',storePath:'/store/christiansicecream',image:img}]})):new Response(JSON.stringify({ok:false}))));
  const path='https://beezio.co/store/christiansicecream';
  const html=await (await storeEdge(new Request(path),context))!.text();
  expect(readLocalCardMeta(html,'og:image')).toBe(localShareImageUrl(path,0));
  const raw=await (await storeEdge(new Request(path+'?bzcard=1'),context))!.text();
  expect(readLocalCardMeta(raw,'og:image')).toBe(img);
 });
 it('gives corporate deals and local events independent photo cards',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-18T20:04:00Z'));
  const p='https://beezio.co/directory/fl/orlando/deals/orlando-cold-stone-2027';
  const r=await townEdge(new Request(localShareUrl(p,4)),context);const html=await r!.text();
  expect(readLocalCardMeta(html,'og:title')).toContain('Cold Stone Creamery');
  expect(readLocalCardMeta(html,'beezio:listing-label')).toBe('Local business: Cold Stone Creamery');
  expect(readLocalCardMeta(html,'og:image')).toBe(localShareImageUrl(p,4));
  expect(readLocalCardMeta(html,'og:description')).toContain('independently owned businesses');
  const e='https://beezio.co/directory/fl/daytona-beach/events/nyes-main-street';
  const er=await townEdge(new Request(localShareUrl(e,3)),context);
  expect(readLocalCardMeta(await er!.text(),'og:image')).toBe(localShareImageUrl(e,3));
 });
 it('returns an actual 1200×630 JPEG with different facts and unchanged image',async()=>{
  const photo=await sharp({create:{width:100,height:100,channels:3,background:'#00aa33'}}).jpeg().toBuffer();
  const a=await renderLocalShareCard('Jingle Bell Bash','Ottumwa, IA',0,photo);
  const b=await renderLocalShareCard('Jingle Bell Bash','Ottumwa, IA',1,photo);
  expect(await sharp(a).metadata()).toMatchObject({format:'jpeg',width:1200,height:630});
  expect(a.equals(b)).toBe(false);
  const outlines=cardTextSvg('Event','Ottumwa',1,true,'','At: Christian’s Ice Cream',Date.parse('2026-12-18T20:15:00Z'),shareOutline);
  expect(outlines).not.toContain('<text');expect(outlines).toContain('<path d=');expect(outlines).toContain('scale(');
  const card=cardTextSvg('Jingle Bell Bash','Ottumwa',1,true,'','At: Christian’s Ice Cream');
  expect(card).toContain('Claim your free');expect(card).toContain('BEEZIO DIRECTORY &amp; MARKETPLACE');expect(card).toContain('At: Christian’s Ice Cream');
  const active=cardTextSvg('Event','Ottumwa',0,true,'','Local business',Date.parse('2026-12-18T20:15:00Z'));
  expect(active).toContain('x="0" y="530" width="1200" height="100"');expect(active).not.toContain('win a $25 gift card of your choice');
  const ended=cardTextSvg('Event','Ottumwa',0,true,'','Local business',Date.parse('2027-01-17T12:25:00Z'));expect(ended).not.toContain('$25 gift card');
 });
 it('downloads only first-party canonical listing and approved public media, rejects arbitrary URL',async()=>{
  const f=vi.fn(async (u:string|URL)=>String(u)===url+'?bzcard=1'?new Response('<meta property="og:title" content="Jingle Bell Bash | Beezio"><meta property="og:description" content="Local event"><meta property="og:url" content="'+url+'"><meta property="og:image" content="https://127.0.0.1/secret">',{headers:{'content-type':'text/html'}}):new Response('Not allowed',{status:404}));
  vi.stubGlobal('fetch',f);
  const invoke=(path:string,variant:string)=>(handler as any)({httpMethod:'GET',queryStringParameters:{path,variant}},{},()=>{});
  expect((await invoke('/events/'+id,'1')).statusCode).toBe(200);
  expect(f.mock.calls.map(c=>String(c[0]))).toEqual([url+'?bzcard=1']);
  expect((await invoke('//evil.test','1')).statusCode).toBe(400);
  expect((await invoke('/events/'+id,'5')).statusCode).toBe(400);
 });
});
