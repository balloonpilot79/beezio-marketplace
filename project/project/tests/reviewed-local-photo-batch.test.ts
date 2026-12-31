import {describe,it,expect,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {townHomeModel} from '../src/components/daytonaMarket.js';
import {townDirectDealSearchData} from '../shared/townDirectDeals';
import townEdge from '../netlify/edge-functions/town-search';
import {handler} from '../netlify/functions/local-share-card';
import {readLocalCardMeta} from '../shared/localShareCard';
const now=Date.parse('2026-12-18T23:00:00Z');
const pairs=[['orlando','orlando-gatorland-visit-orlando-2026'],['orlando','orlando-rosen-holiday-2026'],['orlando','orlando-cold-stone-2027'],['tampa','melting-happy']];
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});
describe('reviewed local offer photography',()=>{
 it.each(pairs)('shares an attributed real image across %s homepage, detail and social card (%s)',async(city,id)=>{
  // Gatorland was reverified on Dec 29; do not pretend new evidence existed Dec 18.
  const evidenceNow=id==='orlando-gatorland-visit-orlando-2026'?Date.parse('2026-12-30T00:00:00Z'):now;
  const model=townHomeModel(city,{city:city,state:'FL'},evidenceNow);
  const deal=model.localDeals.find(x=>x.id===id)!;
  expect(deal.photo?.credit).toBeTruthy();expect(deal.photo?.source).toMatch(/^https:\/\/commons.wikimedia.org/);expect(deal.photo?.license).toBeTruthy();
  const photo=readFileSync('public'+deal.photo!.url);
  expect(await sharp(photo).metadata()).toMatchObject({format:'webp'});
  const detail=townDirectDealSearchData('fl',city,evidenceNow,id)!;
  expect(detail.image).toBe('https://beezio.co'+deal.photo!.url);
  expect(detail.content).toContain(deal.photo!.credit);expect(detail.content).toContain(deal.photo!.licenseLabel!);
  vi.useFakeTimers();vi.setSystemTime(evidenceNow);
  const path='/directory/fl/'+city+'/deals/'+id;
  const context={next:async()=>new Response('<html><head></head><body><div id="root"></div></body></html>',{headers:{'content-type':'text/html'}})};
  const raw=await townEdge(new Request('https://beezio.co'+path+'?bzcard=1'),context);const rawHtml=await raw!.text();
  expect(readLocalCardMeta(rawHtml,'og:image')).toBe(detail.image);
  const fetchMock=vi.fn(async(u:string|URL)=>String(u).includes('bzcard=1')?new Response(rawHtml):String(u)===detail.image?new Response(photo,{headers:{'content-type':'image/webp'}}):new Response('not found',{status:404}));
  vi.stubGlobal('fetch',fetchMock);
  const card=await (handler as any)({httpMethod:'GET',queryStringParameters:{path,variant:'4'}},{},()=>{});
  expect(card.statusCode).toBe(200);expect(await sharp(Buffer.from(card.body,'base64')).metadata()).toMatchObject({format:'jpeg',width:1200,height:630});
  expect(fetchMock.mock.calls.map(x=>String(x[0]))).toContain(detail.image);
 });
 it('preserves licensed artwork for archived independent promos but does not publish those as automatic coupons',async()=>{
  for(const [city,id] of [['tampa','stones-tacos'],['orlando','sushi-saint-bites'],['fort-lauderdale','fort-lauderdale-catch-cut-holiday-2026']]){
   const model=townHomeModel(city,{city,state:'FL'},now);
   expect(model.localDeals.some(d=>d.id===id)).toBe(false);
   expect(townDirectDealSearchData('fl',city,now,id)?.noindex).toBe(true);
  }
 });
 it('honors expirations and protects different towns',()=>{
  const expired=townHomeModel('orlando',{city:'Orlando',state:'FL'},Date.parse('2027-01-02T00:00:00Z'));
  expect(expired.localDeals.some(x=>x.id==='orlando-gatorland-visit-orlando-2026')).toBe(false);
  expect(expired.localDeals.some(x=>x.id==='orlando-rosen-holiday-2026')).toBe(false);
  expect(townHomeModel('orlando',{city:'Orlando',state:'OK'},now).localDeals).toEqual([]);
 });
});
