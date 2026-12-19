import {beforeEach,afterEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({db:vi.fn(),admin:vi.fn(),profile:vi.fn(),user:vi.fn()}));
vi.mock('../netlify/functions/_lib/auth',()=>({requireAdmin:mocks.admin,requireAuthenticatedProfile:mocks.profile,
 getAuthedUser:mocks.user,extractAuthHeader:(event:any)=>event.headers.authorization}));
vi.mock('../netlify/functions/_lib/supabase',()=>({createSupabaseAdmin:mocks.db}));
import {handler} from '../netlify/functions/local-business-giveaway';
const uuid='10000000-0000-4000-8000-000000000001';
const rules='Fixture terms only. This example uses free entry and does not require purchases or posting.';
const invoke=async(method='POST',body:any={},qs:any={})=>await handler({httpMethod:method,headers:{authorization:'Bearer fake'},body:JSON.stringify({id:uuid,...body}),queryStringParameters:qs} as any,{} as any) as any;
const rpc=vi.fn();
beforeEach(()=>{
 vi.stubEnv('BEEZIO_BUSINESS_GIVEAWAY_PUBLIC_ENABLED','true');
 vi.stubEnv('GIVEAWAY_TURNSTILE_HOSTNAME','beezio.co');
 vi.stubEnv('GIVEAWAY_TURNSTILE_SITE_KEY','fixture-site');
 vi.stubEnv('GIVEAWAY_TURNSTILE_SECRET','fixture-secret');
 mocks.admin.mockResolvedValue({userId:'trusted-admin'});
 mocks.user.mockResolvedValue({user:{id:'caller',email:'fixture@example.test',email_confirmed_at:'date'}});
 rpc.mockResolvedValue({data:'entered',error:null});
 mocks.db.mockReturnValue({rpc,from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:()=>Promise.resolve({data:null,error:null})})})})})});
});
afterEach(()=>{vi.resetAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('keeps the merchant program disabled without its own release flag',async()=>{
 vi.stubEnv('BEEZIO_BUSINESS_GIVEAWAY_PUBLIC_ENABLED','false');
 expect((await invoke('GET',{},{})).statusCode).toBe(503);
 expect(mocks.db).not.toHaveBeenCalled();
});
it('only allows admin publication after rules, prize confirmation and human provider configuration',async()=>{
 mocks.admin.mockRejectedValueOnce({statusCode:403});
 expect((await invoke('POST',{action:'approve',confirm:true,rules})).statusCode).toBe(403);
 expect((await invoke('POST',{action:'approve',confirm:false,rules})).statusCode).toBe(400);
 vi.stubEnv('GIVEAWAY_TURNSTILE_SECRET','');
 expect((await invoke('POST',{action:'approve',confirm:true,rules})).statusCode).toBe(503);
 expect(rpc).not.toHaveBeenCalled();
 vi.stubEnv('GIVEAWAY_TURNSTILE_SECRET','fixture-secret');
 rpc.mockResolvedValueOnce({data:'approved',error:null});
 expect(JSON.parse((await invoke('POST',{action:'approve',confirm:true,rules})).body).status).toBe('approved');
 expect(rpc).toHaveBeenCalledWith('approve_business_giveaway',{claim:uuid,approved_rules:rules,reviewer:'trusted-admin'});
});
it('rejects incomplete eligibility or verification and uses verified caller for a free entry',async()=>{
 const bad=vi.fn(async()=>new Response(JSON.stringify({success:true,hostname:'beezio.co',action:'giveaway_entry'})));
 vi.stubGlobal('fetch',bad);
 expect((await invoke('POST',{action:'enter',rules,accepted:true,eligible:false,proof:'human'})).statusCode).toBe(400);
 expect(bad).not.toHaveBeenCalled();
 expect((await invoke('POST',{action:'enter',rules,accepted:true,eligible:true,proof:'human'})).statusCode).toBe(400);
 expect(rpc).not.toHaveBeenCalled();
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({success:true,hostname:'beezio.co',action:'local_giveaway_entry'}))));
 rpc.mockResolvedValueOnce({data:'profile',error:null});
 expect((await invoke('POST',{action:'enter',rules,accepted:true,eligible:true,proof:'human',userId:'spoofed'})).statusCode).toBe(200);
 expect(rpc).toHaveBeenLastCalledWith('enter_business_giveaway',{claim:uuid,entrant:'caller',entrant_profile:'profile',accepted_rules:rules});
});
it('does not allow unauthenticated or non-admin winner contact or fulfillment',async()=>{
 mocks.admin.mockRejectedValue({statusCode:403});
 expect((await invoke('GET',{},{view:'admin',id:uuid,contact:'1'})).statusCode).toBe(403);
 expect((await invoke('POST',{action:'fulfill',confirm:true,reference:'fixture'})).statusCode).toBe(403);
 expect(rpc).not.toHaveBeenCalled();
});
