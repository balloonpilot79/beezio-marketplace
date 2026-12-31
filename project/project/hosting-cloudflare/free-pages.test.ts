import { describe,it,expect,vi } from 'vitest';
import { freePages,allowedFreeApiNames } from './free-pages';
import { publicFreeHandlers,privateFreeHandlers,accountFreeHandlers } from './free-api';
const asset={ASSETS:{fetch:vi.fn(async()=>new Response('asset'))}};
describe('independent free Cloudflare routing',()=>{
it('keeps the API allowlist aligned with the backend',()=> expect([...allowedFreeApiNames].sort()).toEqual([...publicFreeHandlers,...privateFreeHandlers,...accountFreeHandlers].sort()));
it('never sends payment/unknown APIs upstream',async()=>{
 const fetcher=vi.fn();for(const path of ['/api/paypal/create-order','/.netlify/functions/paypal-webhook','/api/unknown']){
 expect((await freePages(new Request('https://beezio.co'+path,{method:'POST',body:'{}'}),asset,fetcher)).status).toBe(503);}
 expect(fetcher).not.toHaveBeenCalled();
});
it('routes known public and verified-user API traffic only to the fixed backend',async()=>{
 const fetcher=vi.fn(async()=>new Response('{"ok":true}',{headers:{'Content-Type':'application/json'}}));
 const result=await freePages(new Request('https://beezio.co/api/public/store/resolve?slug=christiansicecream'),asset,fetcher);
 expect(result.status).toBe(200);expect(String(fetcher.mock.calls[0][0])).toBe('https://jzciypbdqkuwrepbfipx.supabase.co/functions/v1/beezio-free-api/public-store-resolve?slug=christiansicecream');
 await freePages(new Request('https://beezio.co/.netlify/functions/seller-add-product',{method:'POST',body:'{}',headers:{Authorization:'Bearer test',Cookie:'private'}}),asset,fetcher);
 const headers=(fetcher.mock.calls[1][1] as RequestInit).headers as Headers;expect(headers.get('Authorization')).toBe('Bearer test');expect(headers.get('Cookie')).toBeNull();
});
});
