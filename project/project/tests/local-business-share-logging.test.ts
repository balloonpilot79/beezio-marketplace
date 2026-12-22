import {beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({from:vi.fn(),auth:vi.fn(),target:vi.fn(),upsert:vi.fn(),rpc:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({from:mocks.from,rpc:mocks.rpc})}));
vi.mock('../netlify/functions/_sharedAuth',()=>({requireEnv:()=> 'test-only',getAuthedUser:mocks.auth,isAdminUser:vi.fn()}));
vi.mock('../netlify/functions/_giveawayTargets',()=>({resolveGiveawayTarget:mocks.target}));
vi.mock('../netlify/functions/_lib/email',()=>({sendTransactionalEmail:vi.fn()}));
import {handler} from '../netlify/functions/discover-giveaway';
const eventId='12345678-1234-4123-8123-123456789012';
const userId='11111111-1111-4111-8111-111111111111';
const body={action:'track_share',eventId,completion:'native_share',targetHint:{market:'ottumwa-ia',store:'christiansicecream'}};
const invoke=(data:object,token='Bearer qa-token')=>(handler as any)({httpMethod:'POST',headers:{authorization:token},body:JSON.stringify(data)},{},()=>{});
describe('ordinary local share tracking, separate from tickets',()=>{
 beforeEach(()=>{vi.clearAllMocks();mocks.auth.mockResolvedValue({user:{id:userId,email:'qa@example.invalid',email_confirmed_at:'2026-12-18'}});mocks.target.mockResolvedValue({id:'store:christiansicecream',market:'ottumwa-ia',title:'Christian’s Ice Cream'});mocks.upsert.mockResolvedValue({error:null});
  mocks.from.mockImplementation((table:string)=>table==='beezio_giveaway_campaign'?{select:()=>({eq:()=>({single:async()=>({data:{id:'discover-local',state:'draft'},error:null})})})}:table==='beezio_local_share_activity'?{select:()=>({eq:()=>({gte:async()=>({count:0,error:null})})}),upsert:mocks.upsert}:(()=>{throw Error('Unexpected table '+table)})());
 });
 it('records verified account and actual target without ticket, even when giveaway closed',async()=>{const r=await invoke(body);expect(r.statusCode).toBe(200);expect(mocks.upsert).toHaveBeenCalledWith({event_id:eventId,user_id:userId,target_id:'store:christiansicecream',market:'ottumwa-ia',completion:'native_share'},{onConflict:'event_id',ignoreDuplicates:true});expect(mocks.rpc).not.toHaveBeenCalled();});
 it('rejects anonymous analytics without blocking ordinary frontend sharing',async()=>{const r=await invoke(body,'');expect(r.statusCode).toBe(401);expect(mocks.upsert).not.toHaveBeenCalled();});
 it('records verified event completion separately from giveaway tickets',async()=>{
  const nativeEvent='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const f=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response(JSON.stringify({activity:{id:nativeEvent,city:'Ottumwa',state:'IA',title:'Future festival',ends_at:'2099-12-19T01:30:00Z'}})));
  try{
   const r=await invoke({...body,targetHint:{market:'ottumwa-ia',event:nativeEvent}});
   expect(r.statusCode).toBe(200);
   expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({target_id:'event:'+nativeEvent,market:'ottumwa-ia'}),expect.anything());
   expect(mocks.rpc).not.toHaveBeenCalled();
  }finally{f.mockRestore()}
 });
 it('does not log canceled share or invalid business',async()=>{expect((await invoke({...body,completion:'cancel'})).statusCode).toBe(400);mocks.target.mockResolvedValue(null);expect((await invoke(body)).statusCode).toBe(400);expect(mocks.upsert).not.toHaveBeenCalled();});
});

it('owner closure blocks new ticket and eligibility writes but preserves official rules',async()=>{
 const rules='Original published rules remain intact';
 mocks.auth.mockResolvedValue({user:{id:userId,email:'qa@example.invalid',email_confirmed_at:'2026-12-18'}});
 mocks.from.mockReset().mockImplementation((table:string)=>{
  if(table!=='beezio_giveaway_campaign')throw Error('Unexpected table '+table);
  return {select:()=>({eq:()=>({single:async()=>({data:{id:'discover-local',state:'scheduled',starts_at:'2020-01-01',ends_at:'2090-01-01',rules},error:null})})})};
 });
 mocks.rpc.mockClear();
 const status=await (handler as any)({httpMethod:'GET',headers:{}},{},()=>{});
 expect(JSON.parse(status.body)).toMatchObject({open:false,siteKey:null,campaign:{rules}});
 for(const action of ['accept','prepare','complete'])expect((await invoke({action})).statusCode).toBe(409);
 expect(mocks.rpc).not.toHaveBeenCalled();
});
