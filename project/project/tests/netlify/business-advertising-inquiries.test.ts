import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
const state=vi.hoisted(()=>({
  role:'seller',verified:true,user:true,queries:[] as unknown[][],rpc:vi.fn(),records:[] as unknown[],statusResult:{id:'11111111-1111-4111-8111-111111111111'} as object|null,
}));
vi.mock('../../netlify/functions/_lib/auth',()=>({
  getAuthedUser:async()=>({user:state.user?{id:'owner-id',email:'verified@example.com',email_confirmed_at:state.verified?'now':undefined}:null}),
  assertEmailVerified:(user:{email_confirmed_at?:string})=>{if(!user.email_confirmed_at)throw Object.assign(new Error('unverified'),{statusCode:403});},
}));
vi.mock('../../netlify/functions/_lib/following',()=>({reply:(statusCode:number,body:unknown)=>({statusCode,body:JSON.stringify(body)})}));
vi.mock('../../netlify/functions/_lib/supabase',()=>({
  createSupabaseAdmin:()=>({
    rpc:state.rpc,
    from(table:string){
      const chain={
        select:(...args:unknown[])=>{state.queries.push([table,'select',...args]);return chain;},
        eq:(...args:unknown[])=>{state.queries.push([table,'eq',...args]);return chain;},
        order:(...args:unknown[])=>{state.queries.push([table,'order',...args]);return chain;},
        range:async(...args:unknown[])=>{state.queries.push([table,'range',...args]);return {data:state.records,error:null};},
        update:(data:unknown)=>{state.queries.push([table,'update',data]);return chain;},
        maybeSingle:async()=>({data:state.statusResult,error:null}),
        then:(resolve:(r:unknown)=>void)=>resolve({data:table==='user_roles'?[{role:state.role}]:state.records,error:null}),
      };
      return chain;
    },
  }),
}));
import {handler} from '../../netlify/functions/business-advertising-inquiries';
const id='11111111-1111-4111-8111-111111111111', day=new Date().toISOString().slice(0,10);
const body={id,business_name:'A business',website:'https://example.com',scope:'national',starts_on:day,ends_on:day,budget:'undecided',notes:'private'};
const invoke=(action:string,method:string='GET',fields?:object,token='Bearer valid')=>handler({
  httpMethod:method,headers:token?{authorization:token}:{},queryStringParameters:{action},body:fields?JSON.stringify(fields):undefined,
} as any,{} as any,()=>{}) as Promise<any>;
describe('advertising inquiry API privacy and no-charge guard',()=>{
  beforeEach(()=>{vi.stubEnv('BEEZIO_ADVERTISING_INQUIRIES_ENABLED','true');state.role='seller';state.verified=true;state.user=true;state.queries=[];state.records=[];state.statusResult={id};state.rpc.mockReset().mockResolvedValue({data:id,error:null});});
  afterEach(()=>vi.unstubAllEnvs());
  it('default-off, blocks unknown payment and anonymous requests',async()=>{
    vi.stubEnv('BEEZIO_ADVERTISING_INQUIRIES_ENABLED','false');expect((await invoke('submit','POST',body)).statusCode).toBe(503);
    vi.stubEnv('BEEZIO_ADVERTISING_INQUIRIES_ENABLED','true');expect((await invoke('checkout','POST',body)).statusCode).toBe(405);
    expect((await invoke('mine','GET',undefined,'')).statusCode).toBe(401);expect(state.rpc).not.toHaveBeenCalled();
  });
  it('rejects unverified, buyer-only and seller admin review',async()=>{
    state.verified=false;expect((await invoke('submit','POST',body)).statusCode).toBe(403);
    state.verified=true;state.role='buyer';expect((await invoke('submit','POST',body)).statusCode).toBe(403);
    state.role='seller';expect((await invoke('review')).statusCode).toBe(403);expect((await invoke('status','POST',{id,expected_status:'submitted',status:'closed'})).statusCode).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it('derives identity from verified auth and discards caller status, ownership, and email',async()=>{
    const result=await invoke('submit','POST',{...body,owner_user_id:'other',contact_email:'spoof@evil.com',status:'closed',charged:true});
    expect(result.statusCode).toBe(201);
    expect(state.rpc).toHaveBeenCalledExactlyOnceWith('submit_business_advertising_inquiry',{p_id:id,p_owner:'owner-id',p_email:'verified@example.com',p_details:{business_name:'A business',website:'https://example.com',scope:'national',city:null,state:null,radius_miles:null,starts_on:day,ends_on:day,budget:'undecided',notes:'private',package_key:'undecided',repeat_interest:'one_time'}});
  });
  it('preserves an optional payment-window preference but not client price or automatic renewal',async()=>{
    const result=await invoke('submit','POST',{...body,package_key:'daily_deal',repeat_interest:'monthly_interest',price_cents:1,auto_renew:true,paypal:'untrusted'});
    expect(result.statusCode).toBe(201);
    const details=state.rpc.mock.calls[0][1].p_details;
    expect(details).toMatchObject({package_key:'daily_deal',repeat_interest:'monthly_interest'});
    expect(details).not.toHaveProperty('price_cents'); expect(details).not.toHaveProperty('auto_renew'); expect(details).not.toHaveProperty('paypal');
    expect((await invoke('submit','POST',{...body,package_key:'monthly_business_plan'})).statusCode).toBe(400);
  });
  it('returned owner history is scoped and not contact-email exposed; admin queue is paginated',async()=>{
    state.records=Array.from({length:26},()=>({id}));
    let result=await invoke('mine');
    expect(JSON.parse(result.body)).toMatchObject({more:true});expect(JSON.parse(result.body).inquiries).toHaveLength(25);
    expect(state.queries).toContainEqual(['business_advertising_inquiries','eq','owner_user_id','owner-id']);
    const select=state.queries.find(x=>x[0]==='business_advertising_inquiries'&&x[1]==='select');expect(select?.[2]).not.toContain('contact_email');
    state.queries=[];state.role='admin';result=await invoke('review');expect(result.statusCode).toBe(200);
    expect(state.queries.find(x=>x[0]==='business_advertising_inquiries'&&x[1]==='select')?.[2]).toContain('contact_email');
    expect(state.queries).toContainEqual(['business_advertising_inquiries','range',0,25]);
  });
  it('reviews only valid status transitions and never starts payments or emits ads',async()=>{
    state.role='admin';expect((await invoke('status','POST',{id,expected_status:'closed',status:'reviewing'})).statusCode).toBe(400);
    expect((await invoke('status','POST',{id,expected_status:'submitted',status:'reviewing'})).statusCode).toBe(200);
    state.statusResult=null;expect((await invoke('status','POST',{id,expected_status:'submitted',status:'closed'})).statusCode).toBe(409);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
