import {describe,it,expect,vi,afterEach} from 'vitest';
import sharp from 'sharp';
import {shareOutline} from '../netlify/functions/_assets/shareOutline';
import townEdge from '../netlify/edge-functions/town-search';
import activityEdge from '../netlify/edge-functions/business-activity-share';
import {handler,renderLocalShareCard} from '../netlify/functions/local-share-card';
import {localShareImageUrl,localShareUrl,localShareFacts,readLocalCardMeta,cardTextSvg} from '../shared/localShareCard';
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
 it('gives Daytona restaurant deals and local events independent photo cards',async()=>{
  vi.useFakeTimers();vi.setSystemTime(new Date('2026-12-18T20:04:00Z'));
  const p='https://beezio.co/directory/fl/daytona-beach/deals/mcks-burger';
  const r=await townEdge(new Request(localShareUrl(p,4)),context);const html=await r!.text();
  expect(readLocalCardMeta(html,'og:title')).toContain('McK’s Tavern');
  expect(readLocalCardMeta(html,'beezio:listing-label')).toBe('Local business: McK’s Tavern');
  expect(readLocalCardMeta(html,'og:image')).toBe(localShareImageUrl(p,4));
  expect(readLocalCardMeta(html,'og:description')).toContain('giveaway spree');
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
  expect(active).toContain('x="0" y="530" width="1200" height="100"');expect(active).toContain('win a $25 gift card of your choice');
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
