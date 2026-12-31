import {requestEvent,handlerResponse} from './adapter';

// Small, explicitly scoped no-payment API for the free migration. Existing
// handlers retain their normal authorization and validation. No general proxy,
// caller-supplied destination, payment, billing, payout or scheduled job.
const publicRead={
  'public-marketplace-products':()=>import('../netlify/functions/public-marketplace-products'),
  'public-product-get':()=>import('../netlify/functions/public-product-get'),
  'public-store-resolve':()=>import('../netlify/functions/public-store-resolve'),
  'public-store-get':()=>import('../netlify/functions/public-store-get'),
  'public-stores':()=>import('../netlify/functions/public-stores'),
  'public-business-activity':()=>import('../netlify/functions/public-business-activity'),
  'public-affiliate-store-get':()=>import('../netlify/functions/public-affiliate-store-get'),
  'public-recruit-resolve':()=>import('../netlify/functions/public-recruit-resolve'),
  'product-variants-public':()=>import('../netlify/functions/product-variants-public'),
  'public-sitemap':()=>import('../netlify/functions/public-sitemap'),
  'public-business-sitemap':()=>import('../netlify/functions/public-business-sitemap'),
};
const privateRead={
  'referral-account-summary':()=>import('../netlify/functions/referral-account-summary'),
  'account-owned-products':()=>import('../netlify/functions/account-owned-products'),
  'seller-dashboard-sales':()=>import('../netlify/functions/seller-dashboard-sales'),
  'buyer-orders':()=>import('../netlify/functions/buyer-orders'),
};
const accountActions={
  'business-follows':()=>import('../netlify/functions/business-follows'),
  'business-engagement':()=>import('../netlify/functions/business-engagement'),
  'business-community':()=>import('../netlify/functions/business-community'),
  'business-advertising-inquiries':()=>import('../netlify/functions/business-advertising-inquiries'),
  'directory-claims':()=>import('../netlify/functions/directory-claims'),
  'seller-add-product':()=>import('../netlify/functions/seller-add-product'),
  'seller-activate-product':()=>import('../netlify/functions/seller-activate-product'),
  'affiliate-products-list':()=>import('../netlify/functions/affiliate-products-list'),
  'affiliate-add-product':()=>import('../netlify/functions/affiliate-add-product'),
  'affiliate-link':()=>import('../netlify/functions/affiliate-link'),
  'store-remove-products':()=>import('../netlify/functions/store-remove-products'),
};
const own=(x:object,k:string)=>Object.prototype.hasOwnProperty.call(x,k);
export const publicFreeHandlers=Object.keys(publicRead);
export const privateFreeHandlers=Object.keys(privateRead);
export const accountFreeHandlers=Object.keys(accountActions);
const all:Record<string,()=>Promise<any>>={...publicRead,...privateRead,...accountActions};
const json=(status:number,body:unknown)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const readMethod=(m:string)=>m==='GET'||m==='HEAD';

// Returns whether a specific request is eligible for dispatch. An auth
// header is not itself identity; each account handler must validate the JWT.
export function classifyFreeApi(name:string,method:string,action:string,hasBearer:boolean,bodyAction:string='') {
  if(own(publicRead,name)) return readMethod(method)?'public':'deny';
  if(name==='referral-account-summary')return method==='GET'&&hasBearer?'account':'deny';
  if(own(privateRead,name))return readMethod(method)&&hasBearer?'account':'deny';
  if(!own(accountActions,name))return 'deny';
  if(name==='business-engagement'&&method==='POST'&&bodyAction==='read')return 'public';
  if(name==='business-follows'&&method==='GET'&&action==='announcement')return 'public';
  if(name==='business-community'&&method==='GET'&&action==='updates')return 'public';
  if(name==='directory-claims'&&method==='GET'&&action==='listing')return 'public';
  // Do not allow any payment or ad checkout within a multiplexed route.
  if(name==='directory-claims'&&(action==='checkout'||bodyAction==='checkout'))return 'deny';
  if(name==='business-advertising-inquiries')return hasBearer&&((method==='GET'&&['mine','review'].includes(action))||(method==='POST'&&['submit','status'].includes(action)))?'account':'deny';
  if(name==='business-follows'&&(action==='track'||bodyAction==='track'))return 'deny';
  if(!hasBearer)return 'deny';
  return method==='GET'||method==='POST'?'account':'deny';
}
export async function freeApi(req:Request) {
  const url=new URL(req.url);
  const name=url.pathname.split('/').filter(Boolean).at(-1)||'';
  if(name==='beezio-free-api'||name==='health')return json(200,{ok:true,mode:'free-no-payment'});
  if(!/^[a-z0-9-]+$/.test(name)||!own(all,name))return json(503,{error:'This service is not enabled in the free release.'});
  if(!['GET','HEAD','POST'].includes(req.method))return json(405,{error:'Method not allowed'});
  let bodyAction='';
  if(req.method==='POST'){
    const contentLength=Number(req.headers.get('content-length')||0);
    if(contentLength>256000)return json(413,{error:'Request too large'});
    const body=await req.clone().text();
    if(body.length>256000)return json(413,{error:'Request too large'});
    try {bodyAction=String(JSON.parse(body||'{}')?.action||'')} catch{return json(400,{error:'Invalid JSON'})}
  }
  const classification=classifyFreeApi(name,req.method,url.searchParams.get('action')||'',/^Bearer\s+\S+$/i.test(req.headers.get('authorization')||''),bodyAction);
  if(classification==='deny')return json(403,{error:'Sign in or use an enabled free feature.'});
  // QA contains temporary fixtures only. Never expose sandbox storefronts or draft data publicly.
  if(classification==='public' && process.env.SUPABASE_URL==='https://khzhpqpcxlyjnyyumvjp.supabase.co')return json(403,{error:'Public catalog is disabled in the isolated test project.'});
  try {
    if(classification==='account'){
      const {getAuthedUser}=await import('../netlify/functions/_lib/auth');
      const identity=await getAuthedUser(req.headers.get('authorization')!);
      if(!identity.user)return json(401,{error:'Sign in to continue.'});
    }
    const mod=await all[name]();
    const handler=mod.handler;
    if(typeof handler!=='function')return json(503,{error:'Service not available'});
    const event=await requestEvent(req);
    // Reconstruct request URL instead of trusting a supplied client URL.
    const origin=new URL('https://beezio.co/.netlify/functions/'+name);
    origin.search=url.search;
    event.rawUrl=origin.href;
    event.path=origin.pathname;
    const response=handlerResponse(await handler(event,{}),req.method);
    const headers=new Headers(response.headers);headers.delete('Set-Cookie');
    if(classification!=='public'||req.headers.get('authorization'))headers.set('Cache-Control','no-store');
    return new Response(response.body,{status:response.status,headers});
  }catch{return json(503,{error:'Service temporarily unavailable.'});}
}
