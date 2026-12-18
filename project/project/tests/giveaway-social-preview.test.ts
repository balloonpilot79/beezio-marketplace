import { afterEach, describe, expect, it, vi } from 'vitest';
import storeSearch from '../netlify/edge-functions/store-search';
import businessActivity from '../netlify/edge-functions/business-activity-share';
import { DEFAULT_PUBLIC_SHARE_IMAGE, injectSearchPage, publicSocialImage } from '../shared/searchMetadata';
import { businessSearchPage } from '../shared/directoryBusinessSeo';
import { townReviewedEventSearchData } from '../shared/townReviewedEvents';
const template='<html><head><title>Old</title><meta property="og:image" content="https://old.example/old.jpg"><meta name="twitter:image" content="https://old.example/old.jpg"></head><body><div id="root"></div></body></html>';
const context={next:async()=>new Response(template,{headers:{'content-type':'text/html'}})};
afterEach(()=>vi.unstubAllGlobals());
describe('share cards for local discovery and giveaways',()=>{
 it('selects real public media and removes stale tags',()=>{
  expect(publicSocialImage('javascript:alert(1)','/placeholder.png','/img/logo.jpg')).toBe('https://beezio.co/img/logo.jpg');
  const html=injectSearchPage(template,{title:'Local café | Beezio',description:'Visit the café.',canonical:'https://beezio.co/store/cafe',content:'',image:'https://beezio.co/img/logo.jpg'});
  expect(html).toContain('property="og:image" content="https://beezio.co/img/logo.jpg"');expect(html).toContain('name="twitter:image" content="https://beezio.co/img/logo.jpg"');expect(html).not.toContain('old.example');
 });
 it('provides a logo/photo on claimed storefronts',async()=>{
  vi.stubGlobal('fetch',vi.fn(async (url:URL)=>url.pathname.includes('public-stores')?new Response(JSON.stringify({ok:true,stores:[{slug:'christiansicecream',name:"Christian’s Ice Cream",storePath:'/store/christiansicecream',image:'https://images.example/christians.jpg'}]}),{headers:{'content-type':'application/json'}}):new Response(JSON.stringify({ok:false}),{headers:{'content-type':'application/json'}})));
  const r=await storeSearch(new Request('https://beezio.co/store/christiansicecream?bzcard=1'),context);const html=await r!.text();
  expect(r?.status).toBe(200);expect(html).toContain('Christian’s Ice Cream | Beezio');expect(html).toContain('property="og:image" content="https://images.example/christians.jpg"');
 });
 it('falls back to the honest Beezio wordmark for unphotographed listings',()=>{
  const page=businessSearchPage('ottumwa-ia','node-1',{name:'Local shop',city:'Ottumwa',state:'IA',address:'1 Main',page:1,category:'retail',stable:true,indexable:true,directory:{category:'Retail'}})!;
  expect(page.image).toBe(DEFAULT_PUBLIC_SHARE_IMAGE);
 });
 it('uses the actual event photo when provided',async()=>{
  const id='12345678-1234-4123-8123-123456789012';
  vi.stubGlobal('fetch',vi.fn(async ()=>new Response(JSON.stringify({activity:{id,title:'Local event',city:'Ottumwa',state:'IA',description:'Event details',image_url:'https://images.example/event.jpg'}}),{headers:{'content-type':'application/json'}})));
  const r=await businessActivity(new Request('https://beezio.co/events/'+id+'?bzcard=1'),context);expect((await r!.text())).toContain('property="og:image" content="https://images.example/event.jpg"');
 });
 it('never reuses Daytona event photos in a different town',()=>{
  const now=Date.parse('2026-12-18T14:00:00Z');
  expect(townReviewedEventSearchData('FL','daytona-beach',now,'nyes-main-street')?.image).toContain('/daytona-market/events/main-street-pier.webp');
  expect(townReviewedEventSearchData('IA','ottumwa',now,'nyes-main-street')?.image).toBe(DEFAULT_PUBLIC_SHARE_IMAGE);
 });
});
