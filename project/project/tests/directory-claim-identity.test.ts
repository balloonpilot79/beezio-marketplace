import {vi,it,expect,beforeEach} from 'vitest';
import {handler} from '../netlify/functions/directory-claims';
import {directoryClaimContinuationPath} from '../src/utils/shareAndEarnLinks';
const stubs=vi.hoisted(()=>({identity:null as any,db:vi.fn(),rpc:vi.fn(),query:vi.fn()}));
vi.mock('../netlify/functions/_lib/auth',async original=>({...await original<any>(),getAuthedUser:async()=>({user:stubs.identity})}));
vi.mock('../netlify/functions/_lib/supabase',()=>({createSupabaseAdmin:()=>stubs.db()}));
const event=(action:string,method='POST',authorization?:string)=>({httpMethod:method,headers:authorization?{authorization}:{},queryStringParameters:{action},rawUrl:'https://beezio.co/.netlify/functions/directory-claims',body:JSON.stringify({authorized:true,details:'Fixture owner claim details',plan:'free'})}) as any;
const invoke=(...args:Parameters<typeof event>)=>handler(event(...args),{} as any,(()=>{}) as any) as Promise<any>;
beforeEach(()=>{vi.clearAllMocks();stubs.identity=null;stubs.db.mockReturnValue({rpc:stubs.rpc,from:stubs.query})});
it('guest claim submissions have no backend authority; unverified account cannot submit',async()=>{
 expect((await invoke('submit')).statusCode).toBe(401);
 expect(stubs.db).not.toHaveBeenCalled();
 stubs.identity={id:'sample',email:'fixture@example.test'};
 expect((await invoke('submit','POST','Bearer fixture')).statusCode).toBe(403);
 expect(stubs.rpc).not.toHaveBeenCalled();
 expect(stubs.query).not.toHaveBeenCalled();
 expect((await invoke('mine','GET','Bearer fixture')).statusCode).toBe(403);
 expect(stubs.query).not.toHaveBeenCalled();
});
it('claim status only queries the identity from verified server session, not incoming claim or owner parameters',async()=>{
 stubs.identity={id:'buyer-fixture',email:'fixture@example.test',email_confirmed_at:'2026-12-18'};
 const eq=vi.fn().mockReturnThis(), order=vi.fn().mockReturnThis(),limit=vi.fn().mockResolvedValue({data:[],error:null});
 stubs.query.mockReturnValue({select:()=>({eq,order,limit})});
 stubs.rpc.mockResolvedValue({data:null,error:null});
 const res=await invoke('mine','GET','Bearer fixture');
 expect(res.statusCode).toBe(200);
 expect(eq).toHaveBeenCalledExactlyOnceWith('claimant_id','buyer-fixture');
 expect(stubs.rpc).toHaveBeenCalledExactlyOnceWith('following_profile',{owner:'buyer-fixture'});
});
it('preserves only the validated exact return after signup/login',()=>{
 const href='/business/claim?market=ottumwa-ia&listing=node-123&category=restaurants&page=1&ref=ABC';
 expect(directoryClaimContinuationPath(href)).toBe(href);
 expect(directoryClaimContinuationPath('https://evil.example'+href)).toBeNull();
 expect(directoryClaimContinuationPath('/business/claim?market=ottumwa-ia&listing=node-123&category=restaurants&page=0')).toBeNull();
});
