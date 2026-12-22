import { afterEach,beforeEach,expect,it,vi } from 'vitest';
vi.mock('../shared/nationalGiveaway',()=>({NATIONAL_GIVEAWAY_PUBLIC_ACTIVE:true}));
const m=vi.hoisted(()=>({create:vi.fn(),generate:vi.fn(),reserve:vi.fn(),campaign:vi.fn(),send:vi.fn(),fetch:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({from:()=>({select:()=>({eq:()=>({single:m.campaign})})}),rpc:m.reserve,auth:{admin:{createUser:m.create,generateLink:m.generate}}})}));
vi.mock('../netlify/functions/_sharedAuth',()=>({requireEnv:()=> 'test-secret'}));
vi.mock('../netlify/functions/_lib/email',()=>({sendTransactionalEmail:m.send}));
import { handler } from '../netlify/functions/giveaway-email';
const event=(body:unknown={},origin='https://beezio.co')=>({httpMethod:'POST',rawUrl:origin+'/.netlify/functions/giveaway-email',headers:{origin,'x-nf-client-connection-ip':'192.0.2.1'},body:JSON.stringify(body)}) as any;
const call=async(body:unknown,origin?:string)=>await handler(event(body,origin),{} as any) as any;
const request={email:'Visitor@example.com',challenge:'test-human',consent:true};
beforeEach(()=>{
 vi.stubEnv('BEEZIO_GIVEAWAY_EMAIL_ENABLED','1');vi.stubEnv('GIVEAWAY_TURNSTILE_HOSTNAME','beezio.co');vi.stubEnv('GIVEAWAY_TURNSTILE_SECRET','test-turnstile');vi.stubEnv('GIVEAWAY_LAUNCH_ENABLED','1');vi.stubEnv('RESEND_API_KEY','test-mail-key');
 m.campaign.mockResolvedValue({data:{state:'scheduled',starts_at:'2020-01-01',ends_at:'2090-01-01'},error:null});
 m.fetch.mockResolvedValue(new Response(JSON.stringify({success:true,hostname:'beezio.co',action:'giveaway_email'})));vi.stubGlobal('fetch',m.fetch);
 m.create.mockResolvedValue({error:null});m.generate.mockResolvedValue({error:null,data:{properties:{email_otp:'123456'}}});m.reserve.mockResolvedValue({data:true,error:null});m.send.mockResolvedValue({sent:true});
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.clearAllMocks()});
it('sends a code only after explicit consent, human proof and reservation; never returns code or creates tickets',async()=>{
 const r=await call({...request,role:'admin',app_metadata:{admin:true}});
 expect(r.statusCode).toBe(200);expect(JSON.parse(r.body)).toEqual({sent:true});
 expect(m.create).toHaveBeenCalledWith({email:'visitor@example.com',email_confirm:false,user_metadata:{role:'buyer'},app_metadata:{beezio_giveaway_only:true}});
 expect(m.reserve.mock.calls[0][0]).toBe('beezio_reserve_giveaway_email');
 expect(JSON.stringify(m.reserve.mock.calls[0][1])).not.toContain('visitor@');
 expect(m.send.mock.calls[0][0].html).toContain('123456');
 expect(r.body).not.toContain('123456');
});
it('uses existing accounts without changing their metadata',async()=>{
 m.create.mockResolvedValue({error:{code:'email_exists'}});
 expect((await call(request)).statusCode).toBe(200);
 expect(m.generate).toHaveBeenCalledWith({type:'magiclink',email:'visitor@example.com'});
});
it('invalid consent, preview, wrong human action and rate limits prevent account and email requests',async()=>{
 expect((await call({...request,consent:false})).statusCode).toBe(400);
 expect((await call(request,'https://deploy-preview-1.example.netlify.app')).statusCode).toBe(403);
 m.fetch.mockResolvedValueOnce(new Response(JSON.stringify({success:true,hostname:'beezio.co',action:'giveaway_entry'})));
 expect((await call(request)).statusCode).toBe(403);
 m.reserve.mockResolvedValue({data:false,error:null});
 expect((await call(request)).statusCode).toBe(429);
 expect(m.create).not.toHaveBeenCalled();expect(m.send).not.toHaveBeenCalled();
});
it('does not report success or leak errors when delivery fails',async()=>{
 m.send.mockResolvedValue({sent:false,reason:'private vendor data'});
 const r=await call(request);expect(r.statusCode).toBe(503);expect(r.body).not.toContain('private vendor data');
});
