import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {handler} from '../netlify/functions/business-engagement';
const fixture=vi.hoisted(()=>({rpc:vi.fn(),auth:vi.fn(),resolve:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({rpc:fixture.rpc})}));
vi.mock('../netlify/functions/_sharedAuth',()=>({requireEnv:()=> 'fixture',getAuthedUser:fixture.auth}));
vi.mock('../netlify/functions/_giveawayTargets',()=>({resolveGiveawayTarget:fixture.resolve}));
const call=(body:object,token=false)=>handler({httpMethod:'POST',headers:token?{authorization:'Bearer user-session'}:{},body:JSON.stringify(body)} as any,{} as any,()=>{}) as Promise<{statusCode:number;body:string}>;
beforeEach(()=>{vi.resetAllMocks();fixture.rpc.mockResolvedValue({data:[{key:'store:shop',likes:1,shares:0,liked:true}],error:null})});
afterEach(()=>vi.unstubAllGlobals());

it('allows only bounded public reads and never accepts a client-provided member',async()=>{
 expect((await call({action:'read',keys:Array.from({length:61},()=> 'store:shop')})).statusCode).toBe(400);
 expect((await call({action:'read',keys:['https://example.invalid']})).statusCode).toBe(400);
 expect((await call({action:'read',keys:['store:shop','store:shop'],member:'injected'})).statusCode).toBe(200);
 expect(fixture.rpc).toHaveBeenCalledExactlyOnceWith('business_engagement_counts',{p_keys:['store:shop'],p_member:null});
});
it('requires verified email and a resolved public business before saving',async()=>{
 const body={action:'like',key:'store:shop',member:'injected',scope:'national:123'};
 expect((await call(body)).statusCode).toBe(401);
 fixture.auth.mockResolvedValue({user:{id:'member',email:'user@example.test'}});
 expect((await call(body,true)).statusCode).toBe(401);
 fixture.auth.mockResolvedValue({user:{id:'member',email:'user@example.test',email_confirmed_at:'2026-12-19'}});
 const fetcher=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({stores:[]})})
  .mockResolvedValueOnce({ok:true,json:async()=>({stores:[{slug:'shop',storePath:'/store/shop'}]})});
 vi.stubGlobal('fetch',fetcher);
 expect((await call(body,true)).statusCode).toBe(404);
 expect((await call(body,true)).statusCode).toBe(200);
 expect(fixture.rpc).toHaveBeenCalledExactlyOnceWith('business_engagement_save',{p_key:'store:shop',p_member:'member',p_action:'like'});
});
