import {afterEach,describe,expect,it,vi} from 'vitest';
import {freePages} from './free-pages';
import {nationalSearchData} from './public-search';
const shell='<html><head><title>Beezio</title></head><body><div id="root"><div><h1>Welcome to Beezio</h1><p>Setting up your marketplace...</p></div></div></body></html>';
const env={ASSETS:{fetch:async()=>new Response(shell,{headers:{'content-type':'text/html','etag':'old'}})}};
const market='daytona-beach-fl',version='a'.repeat(24);
const preview={schema:1,slug:market,state:'FL',name:'Daytona Beach',rows:Array.from({length:16},(_,i)=>[`Real & Shop ${i}`,'retail',`${i} Main Street`])};
afterEach(()=>vi.unstubAllGlobals());
describe('Cloudflare public search routes',()=>{
 it('renders the existing verified town names and links before React',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(preview)));
  const r=await freePages(new Request('https://beezio.co/directory/fl/daytona-beach?ref=test'),env);
  const h=await r.text();expect(r.status).toBe(200);expect(h).toContain('Real &amp; Shop 15');expect(h).toContain('rel="canonical" href="https://beezio.co/directory/fl/daytona-beach"');expect(h).not.toContain('Setting up your marketplace');expect(h).toContain('CollectionPage');
 });
 it('keeps business address and valid canonical and noindexes previews',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(target:string)=>{
   if(target.endsWith('/manifest.json'))return Response.json({schema_version:1,market:{slug:market,name:'Daytona Beach',state:'FL'},version,categories:{services:{pages:[version+'/services/1.json']}}});
   if(target.endsWith('/business-index.json'))return Response.json({schema:1,slug:market,version,listings:{'way-10':['services',1,1]}});
   if(target.endsWith('/services/1.json'))return Response.json([{id:'way-10',name:'Example Services',address:{line1:'12 Main'}}]);
   throw Error('Unexpected request');
  }));
  const path='/directory/fl/daytona-beach/way-10';const r=await freePages(new Request('https://preview.beezio-coupon-review.pages.dev'+path),env);const h=await r.text();expect(r.status).toBe(200);expect(h).toContain('Example Services');expect(h).toContain('12 Main');expect(h).toContain('https://beezio.co'+path);expect(r.headers.get('x-robots-tag')).toContain('noindex');expect(h).toContain('content="noindex,nofollow"');expect(h).not.toContain('/.netlify/functions/local-share-card');
 });
 it('returns temporary-unavailable on storage outages instead of indexable loading shell',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>{throw Error('offline')}));const r=await freePages(new Request('https://beezio.co/directory/fl/daytona-beach'),env);expect(r.status).toBe(503);expect(r.headers.get('retry-after')).toBe('120');
 });
 it('renders the current national offers and real travel destinations from the same feed',async()=>{
  const page=nationalSearchData(Date.parse('2026-12-30T23:00:00Z'));expect(page.content).toContain('Free medium fries');expect(page.content).toContain('Destination deals');expect(page.content).toContain('Gatlinburg');expect(page.content).toContain('Official merchant source');
  const r=await freePages(new Request('https://beezio.co/national-deals'),env);expect(r.status).toBe(200);expect(await r.text()).toContain('Vacation, hotel &amp; attraction savings');
 });
 it('uses fixed public store APIs only, with no account or cookie data',async()=>{
  const f=vi.fn(async(input:URL)=>input.pathname.endsWith('/public-stores')?Response.json({ok:true,stores:[{slug:'christiansicecream',name:'Christian’s Ice Cream',storePath:'/store/christiansicecream',description:'Ice cream in Ottumwa',directory:{enabled:true,category:'restaurant',city:'Ottumwa',state:'IA',phone:''}}]}):Response.json({ok:true,seller:{bio:'Serving Blue Bunny ice cream'},products:[]}));
  const r=await freePages(new Request('https://beezio.co/store/christiansicecream?ref=abc',{headers:{Cookie:'private'}}),env,f as typeof fetch);const html=await r.text();expect(r.status).toBe(200);expect(html).toContain('Christian’s Ice Cream');expect(html).toContain('Blue Bunny');expect(html).toContain('Christian’s Ice Cream in Ottumwa, Iowa | Beezio');expect(html).toContain('Listed in Ottumwa, Iowa.');expect(html).toContain('rel="canonical" href="https://beezio.co/store/christiansicecream"');expect(html).not.toContain('ref=abc');expect(f.mock.calls.length).toBe(2);expect(f.mock.calls.every(([u])=>u.hostname==='jzciypbdqkuwrepbfipx.supabase.co')).toBe(true);
 });
 it('retains previous direct deal status and private paths',async()=>{
  const r=await freePages(new Request('https://beezio.co/directory/ia/ottumwa/deals/not-a-real-deal'),env);expect(r.status).toBe(404);expect(r.headers.get('x-robots-tag')).toContain('noindex');
  const r2=await freePages(new Request('https://beezio.co/account'),env);expect(await r2.text()).toBe(shell);
 });
});
