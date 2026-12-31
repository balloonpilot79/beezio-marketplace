import {requestEvent,handlerResponse,previewApiPermitted} from './adapter';
import {modules} from './registry';
import {aliases} from './aliases';
const json=(status:number,body:unknown)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
// Prototype only, with mutations intentionally disabled even if someone supplies live secrets.
// No scheduled jobs, real payment capture, signup, or production domain mapping.
export default {async fetch(request:Request,env:{ASSETS:{fetch:(r:Request)=>Promise<Response>}}) {
  const url=new URL(request.url), path=url.pathname;
  if(path==='/__continuity/health')return json(200,{ok:true,mode:'migration-preview',writes:false});
  if(path==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain','X-Robots-Tag':'noindex'}});
  if(path==='/ambassadors')return Response.redirect(new URL('/referrals',url),301);
  if(path==='/plans')return Response.redirect(new URL('/pricing',url),302);
  if(path.startsWith('/api/placeholder/'))return Response.redirect(new URL('/bumblebee.svg',url),302);
  const name=aliases[path]??(/^\/\.netlify\/functions\/([a-z0-9-]+)$/.exec(path)?.[1]);
  if(name||path.startsWith('/api/')||path.startsWith('/.netlify/functions/')) {
    if(!name||!Object.prototype.hasOwnProperty.call(modules,name))return json(503,{error:'Feature not yet migrated'});
    if(!previewApiPermitted(name,request.method))return json(503,{error:'Feature disabled in migration preview'});
    try {const mod=await modules[name]();const handler=mod.handler;if(typeof handler!=='function')return json(503,{error:'Unsupported handler'});const result=await handler(await requestEvent(request),{});return handlerResponse(result,request.method);}
    catch{return json(503,{error:'Migration preview service unavailable'});}
  }
  if(path.startsWith('/admin')||path.startsWith('/business')||path.startsWith('/account')||path.startsWith('/cart')||path.startsWith('/checkout'))return json(503,{error:'Account and checkout unavailable in migration preview'});
  const asset=path==='/'?new Request(new URL('/home-entry.html',url),request):request;
  const response=await env.ASSETS.fetch(asset);
  const headers=new Headers(response.headers);headers.set('X-Robots-Tag','noindex, nofollow');
  return new Response(response.body,{status:response.status,headers});
}};
