// Host portability layer. Do not bypass a handler's existing authentication or validation.
type HandlerResult = { statusCode: number; body?: string; headers?: Record<string,string>; multiValueHeaders?: Record<string,string[]>; isBase64Encoded?: boolean };
export async function requestEvent(req: Request) {
  const url = new URL(req.url);
  const headers: Record<string,string> = Object.fromEntries(req.headers);
  // Cloudflare's own ingress header is the only trusted client IP source.
  for (const key of ['x-nf-client-connection-ip','client-ip','x-real-ip','x-forwarded-for']) delete headers[key];
  const ip=req.headers.get('cf-connecting-ip');
  if(ip) headers['x-nf-client-connection-ip']=ip;
  const queryStringParameters=Object.fromEntries(url.searchParams);
  const multiValueQueryStringParameters:Record<string,string[]>={};
  for(const [key,value] of url.searchParams) (multiValueQueryStringParameters[key]??=[]).push(value);
  const noBody=req.method==='GET'||req.method==='HEAD';
  const contentType=(req.headers.get('content-type')||'').toLowerCase();
  const binary=!noBody&&!!contentType&&!/^(application\/(?:json|[^;]+\+json|x-www-form-urlencoded)|text\/)/.test(contentType);
  const body=noBody?null:binary?Buffer.from(await req.arrayBuffer()).toString('base64'):await req.text();
  return {httpMethod:req.method,headers,multiValueHeaders:Object.fromEntries(Object.entries(headers).map(([k,v])=>[k,[v]])),path:url.pathname,rawUrl:url.href,rawQuery:url.search.slice(1),queryStringParameters,multiValueQueryStringParameters,body,isBase64Encoded:binary};
}
export function handlerResponse(result: HandlerResult,method:string) {
  if(!Number.isInteger(result.statusCode)||result.statusCode<200||result.statusCode>599) throw new Error('Invalid handler status');
  const headers=new Headers(result.headers||{});
  for(const [key,vals] of Object.entries(result.multiValueHeaders||{})){headers.delete(key);for(const val of vals)headers.append(key,val);}
  const noBody=method==='HEAD'||[204,205,304].includes(result.statusCode);
  const body=noBody?null:result.isBase64Encoded?Uint8Array.from(Buffer.from(result.body||'','base64')):result.body||'';
  return new Response(body,{status:result.statusCode,headers});
}
export function previewApiPermitted(name:string,method:string) {
  // Preview is explicitly restricted to audited public read-only endpoints.
  return ['GET','HEAD'].includes(method)&&new Set(['health','public-marketplace-products','public-product-get','public-store-resolve','public-store-get','public-stores','public-business-activity','public-sitemap','public-business-sitemap','public-recruit-resolve','public-affiliate-store-get','paypal-status']).has(name);
}
