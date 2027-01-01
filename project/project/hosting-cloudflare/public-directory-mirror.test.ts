import {describe,it,expect,vi} from 'vitest';
import {createDirectoryMirrorReader} from '../shared/publicDirectoryMirror';
import townSearch from '../netlify/edge-functions/town-search';
const root='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/';
const scope='ottumwa-ia',v='c21e046ede7261e90bb56e3a',sha='a'.repeat(64),manifest=scope+'/manifest.json',page=scope+'/'+v+'/restaurants/1.json',preview='town-seo-preview-'+scope+'/manifest.json';
const rows=Array.from({length:16},(_,i)=>({id:'node-'+(i+1),name:'Fixture Business '+(i+1),address:{line1:(i+1)+' Main',city:'Ottumwa',region:'IA'}}));
const data={schema_version:1,market:{slug:scope,name:'Ottumwa',state:'IA'},version:v,categories:{restaurants:{pages:[v+'/restaurants/1.json']}},listing_count:259};
const indexPath='__beezio-directory-mirror';
const fixtures:Record<string,unknown>={
 [`/${indexPath}/index.json`]:{schema:1,scopes:[scope,'town-seo-nearby-ia']},
 [`/${indexPath}/${scope}/index.json`]:{schema:1,objects:{[manifest]:sha,[page]:sha,[preview]:sha}},
 [`/${indexPath}/${scope}/${sha}.json`]:{[manifest]:JSON.stringify(data),[page]:JSON.stringify(rows),[preview]:JSON.stringify({schema:1,slug:scope,name:'Ottumwa',state:'IA',rows:rows.map(x=>[x.name,'restaurants',x.address.line1])})},
 [`/${indexPath}/town-seo-nearby-ia/index.json`]:{schema:1,objects:{'town-seo-nearby-ia/manifest.json':sha}},
 [`/${indexPath}/town-seo-nearby-ia/${sha}.json`]:{'town-seo-nearby-ia/manifest.json':JSON.stringify({schema:1,state:'IA',towns:{}})},
};
const staticFetch=()=>vi.fn(async(path:string)=>fixtures[path]?Response.json(fixtures[path]):new Response('<html>',{headers:{'content-type':'text/html'}}));
describe('bounded public directory mirror',()=>{
 it('same town manifest, category, town SSR all use exact static assets; no origin calls',async()=>{
 const asset=staticFetch(),origin=vi.fn(async()=>Response.json({}));const read=createDirectoryMirrorReader(asset,origin as typeof fetch);
 expect(await (await read(root+manifest)).json()).toEqual(data);expect(await (await read(root+page)).json()).toEqual(rows);
 const shell=()=>Promise.resolve(new Response('<html><head><title>Beezio</title></head><body><div id="root">Loading</div></body></html>',{headers:{'content-type':'text/html'}}));
 const town=await townSearch(new Request('https://beezio.co/directory/ia/ottumwa'),{next:shell},read);
 expect(await town?.text()).toContain('Fixture Business 16');
 const business=await townSearch(new Request('https://beezio.co/directory/ia/ottumwa/node-1?category=restaurants&page=1'),{next:shell},read);
 expect(await business?.text()).toContain('Fixture Business 1');expect(origin).not.toHaveBeenCalled();expect(asset.mock.calls.filter(([p])=>p.endsWith('/'+sha+'.json')).length).toBe(2);
 });
 it('declared mirror never falls back for missing, malformed or credentialed data; undeclared remains normal',async()=>{
 const asset=staticFetch(),origin=vi.fn(async()=>Response.json({fallback:true}));const read=createDirectoryMirrorReader(asset,origin as typeof fetch);
 expect((await read(root+scope+'/'+v+'/retail/1.json')).status).toBe(404);
 expect((await read(root+page,{headers:{authorization:'Bearer secret'}})).status).toBe(503);
 expect(origin).not.toHaveBeenCalled();expect(await (await read(root+'daytona-beach-fl/manifest.json')).json()).toEqual({fallback:true});
 const broken=createDirectoryMirrorReader(async()=>new Response('bad'),origin as typeof fetch);expect((await broken(root+manifest)).status).toBe(503);expect(origin).toHaveBeenCalledTimes(1);
 });
});

describe('compact singleton global scope',()=>{
 it('delivers exact verified bytes from one index; malformed/tampered fail closed',async()=>{
  const scope='site-index',path='site-index/manifest.json',body='{"schema":1,"states":{"IA":1}}\n';
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))),x=>x.toString(16).padStart(2,'0')).join('');
  const asset=vi.fn(async(p:string)=>Response.json(p.endsWith('/site-index/index.json')?{schema:2,objects:{[path]:{sha256:sha,body}}}:{schema:1,scopes:[scope]}));
  const origin=vi.fn(async()=>Response.json({fallback:true}));const read=createDirectoryMirrorReader(asset,origin as typeof fetch);
  const resp=await read(root+path);expect(resp.status).toBe(200);expect(await resp.text()).toBe(body);
  expect(asset).toHaveBeenCalledTimes(2);expect(origin).not.toHaveBeenCalled();
  expect((await read(root+path,{headers:{cookie:'x'}})).status).toBe(503);
  for(const bad of [
   {schema:2,objects:{[path]:{sha256:sha,body:body+' '}}},
   {schema:2,objects:{['site-index-state-ia/manifest.json']:{sha256:sha,body}}},
   {schema:2,objects:{[path]:{sha256:sha,body},['site-index-state-ia/manifest.json']:{sha256:sha,body}}},
  ]){
   const broken=createDirectoryMirrorReader(async(p:string)=>Response.json(p.endsWith('/site-index/index.json')?bad:{schema:1,scopes:[scope]}),origin as typeof fetch);
   expect((await broken(root+path)).status).toBe(503);
  }
  expect(origin).not.toHaveBeenCalled();
 });
});


describe('optional nearby index in a complete retained state',()=>{
 it.each([['ct','groton'],['ut','alpine']])('holds missing optional %s index only when all published towns are mirrored',async(state,town)=>{
  const stateScope='site-index-state-'+state,key=stateScope+'/manifest.json',nearby='town-seo-nearby-'+state+'/manifest.json';
  const complete=[stateScope,town+'-'+state];
  async function reader(towns:string[][],scopes:string[]=complete){
   const body=JSON.stringify({schema:1,state:state.toUpperCase(),towns});
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))),x=>x.toString(16).padStart(2,'0')).join('');
   const origin=vi.fn(async()=>Response.json({fallback:true}));
   const assets=vi.fn(async(p:string)=>Response.json(p.endsWith('/'+stateScope+'/index.json')?{schema:2,objects:{[key]:{sha256:sha,body}}}:{schema:1,scopes}));
   return {origin,read:createDirectoryMirrorReader(assets,origin as typeof fetch)};
  }
  const full=await reader([[town,town]]);expect((await full.read(root+nearby)).status).toBe(404);expect(full.origin).not.toHaveBeenCalled();
  expect(await (await full.read(root+'town-seo-nearby-fl/manifest.json')).json()).toEqual({fallback:true});expect(full.origin).toHaveBeenCalledTimes(1);
  const partial=await reader([[town,town],['other-town','Other Town']]);expect(await (await partial.read(root+nearby)).json()).toEqual({fallback:true});expect(partial.origin).toHaveBeenCalledTimes(1);
  const noState=await reader([[town,town]],[town+'-'+state]);expect(await (await noState.read(root+nearby)).json()).toEqual({fallback:true});expect(noState.origin).toHaveBeenCalledTimes(1);
 });
});
