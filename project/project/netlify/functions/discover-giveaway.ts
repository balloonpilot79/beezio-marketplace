import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import type { Handler } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { requireEnv, getAuthedUser, isAdminUser } from './_sharedAuth';
import { resolveGiveawayTarget } from './_giveawayTargets';
import {hasGiveawayEntryTarget,resolveGiveawayEntryTarget} from './_giveawayEntryTargets';
import {resolveEventShareTarget} from './_eventShareTarget';
import { sendTransactionalEmail } from './_lib/email';

const json=(statusCode:number,body:unknown)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body:JSON.stringify(body)});
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const trim=(x:unknown)=>typeof x==='string'?x.trim():'';
const cfg=()=>({site:trim(process.env.GIVEAWAY_TURNSTILE_SITE_KEY),secret:trim(process.env.GIVEAWAY_TURNSTILE_SECRET),host:trim(process.env.GIVEAWAY_TURNSTILE_HOSTNAME)});
function providerConfigured(){const c=cfg();return !!(c.site&&c.secret&&c.host==='beezio.co');}
function configured(){return providerConfigured()&&process.env.GIVEAWAY_LAUNCH_ENABLED!=='0';}
async function human(token:string){if(!providerConfigured()||!token||token.length>2048)return false;const c=cfg();
 const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:c.secret,response:token}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)return false;const d=await r.json();return d.success===true&&d.hostname===c.host&&d.action==='giveaway_entry';
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const handler:Handler=async event=>{
 try{
 const url=requireEnv('SUPABASE_URL',['VITE_SUPABASE_URL']),anon=requireEnv('SUPABASE_ANON_KEY',['VITE_SUPABASE_ANON_KEY']),secret=requireEnv('SUPABASE_SERVICE_ROLE_KEY');
 const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 const campaign=await db.from('beezio_giveaway_campaign').select('id,state,starts_at,ends_at,rules,prize_cents,sponsor_identity,sponsor_contact_email,human_verified_at,email_verified_at').eq('id','discover-local').single();
 if(campaign.error)return json(503,{error:'Giveaway unavailable'});
 const c=campaign.data, open=NATIONAL_GIVEAWAY_PUBLIC_ACTIVE&&configured()&&c.state==='scheduled'&&Date.now()>=Date.parse(c.starts_at)&&Date.now()<Date.parse(c.ends_at);
 if(event.httpMethod==='GET'){
  const selectedInput=event.queryStringParameters||{};
  const selected=hasGiveawayEntryTarget(selectedInput)?await resolveGiveawayEntryTarget(selectedInput).catch(()=>null):null;
  // Actual town-card context supplies the target. No arbitrary nationwide cap or caller-provided business data.
  return json(200,{campaign:{id:c.id,state:c.state,starts_at:c.starts_at,ends_at:c.ends_at,rules:c.rules,prize_cents:c.prize_cents,sponsor_identity:c.sponsor_identity,sponsor_contact_email:c.sponsor_contact_email},open,siteKey:open?cfg().site:null,targets:selected?[selected]:[],selected});
 }
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed'});
 if(!event.body||event.body.length>24000)return json(400,{error:'Invalid request'});
 const body=JSON.parse(event.body); const authHeader=trim(event.headers.authorization||event.headers.Authorization);
 if(!authHeader.startsWith('Bearer '))return json(401,{error:'Sign in to enter'});
 const {user}=await getAuthedUser({supabaseUrl:url,anonKey:anon,authHeader});
 if(!user?.email||!user.email_confirmed_at)return json(401,{error:'Verified email required'});
 const session=hash(authHeader),userId=user.id;
 if(body.action==='track_share'){
  // Ordinary shares are analytics, never giveaway tickets or payouts.
  const id=trim(body.eventId),completion=trim(body.completion);
  if(!uuid.test(id)||!['native_share','copy_link'].includes(completion))return json(400,{error:'Invalid share action'});
  const target=await (body.targetHint?.event?resolveEventShareTarget(body.targetHint):body.targetHint?.deal?resolveGiveawayEntryTarget(body.targetHint):resolveGiveawayTarget(body.targetHint||{})).catch(()=>null);
  if(!target)return json(400,{error:'Unknown local business or event'});
  const {count,error}=await db.from('beezio_local_share_activity').select('event_id',{count:'exact',head:true}).eq('user_id',userId).gte('created_at',new Date(Date.now()-60000).toISOString());
  if(error||count===null||count>=20)return json(429,{error:'Share analytics limited'});
  const saved=await db.from('beezio_local_share_activity').upsert({event_id:id,user_id:userId,target_id:target.id,market:target.market,completion},{onConflict:'event_id',ignoreDuplicates:true});
  return saved.error?json(503,{recorded:false}):json(200,{recorded:true});
 }

 if(body.action==='mine'){
  const {count,error}=await db.from('beezio_giveaway_tickets').select('id',{count:'exact',head:true}).eq('user_id',userId);
  const accepted=await db.from('beezio_giveaway_eligibility').select('user_id').eq('user_id',userId).eq('rules',c.rules).maybeSingle();
  return error||accepted.error?json(503,{error:'Ticket service unavailable'}):json(200,{count,accepted:!!accepted.data});
 }
 if(['draw','activate','admin_status','smoke_human','email_smoke_start','email_smoke_confirm','add_target','notice','fulfill','alternate'].includes(body.action)){
  if(!await isAdminUser({supabaseUrl:url,serviceRoleKey:secret,userId}))return json(403,{error:'Admin required'});
  const draw=await db.from('beezio_giveaway_draw').select('*').eq('id','discover-local').maybeSingle();
  if(body.action==='admin_status'){
   const ticket=draw.data?.winning_ticket?await db.from('beezio_giveaway_tickets').select('user_id').eq('id',draw.data.winning_ticket).single():null;
   const winner=ticket?.data?.user_id?await db.from('beezio_giveaway_eligibility').select('name,verified_email').eq('user_id',ticket.data.user_id).single():null;
   return json(200,{campaign:c,draw:draw.data,winner:winner?.data||null,configured:configured(),activationAuthorized:!!(c.human_verified_at&&c.email_verified_at),smokeSiteKey:providerConfigured()?cfg().site:null,emailProviderConfigured:!!process.env.RESEND_API_KEY});
  }
  if(body.action==='smoke_human'){
   if(!await human(trim(body.challenge)))return json(403,{error:'Human challenge verification failed.'});
   const r=await db.from('beezio_giveaway_campaign').update({human_verified_at:new Date().toISOString(),human_verified_by:userId}).eq('id','discover-local').eq('state','draft').select('id').maybeSingle();
   return r.error||!r.data?json(409,{error:'Provider proof can only be saved on the draft'}):json(200,{verified:true,message:'Actual Turnstile challenge verified; no tickets created.'});
  }
  if(body.action==='email_smoke_start'){
   if(body.confirmSend!==true||c.state!=='draft')return json(400,{error:'Confirm sending one test code to support@beezio.co while the campaign is draft'});
   const code=String(randomInt(10000000,100000000));const digest=hash(code+secret);
   const reserved=await db.rpc('beezio_giveaway_email_reserve',{p_hash:digest});
   if(reserved.error)return json(409,{error:'Wait at least two minutes before sending a new test.'});
   const r=await sendTransactionalEmail({to:'support@beezio.co',subject:'Beezio giveaway verification code (not a prize)',html:'<p>Admin-only provider check. No giveaway entry or prize is created.</p><p>Code: <strong>'+code+'</strong></p><p>Expires in 15 minutes.</p>',timeoutMs:10000,idempotencyKey:'giveaway-verification-'+digest});
   if(!r.sent||!r.providerId)return json(503,{error:'Email test was not accepted by the configured provider'});
   const saved=await db.from('beezio_giveaway_email_check').update({provider_reference:r.providerId}).eq('id','discover-local').eq('code_hash',digest).select('id').maybeSingle();
   return saved.error||!saved.data?json(503,{error:'Provider accepted but proof record could not be saved'}):json(200,{message:'Code accepted for delivery to support@beezio.co. Check the mailbox and enter it.'});
  }
  if(body.action==='email_smoke_confirm'){
   const code=trim(body.code);if(!/^\d{8}$/.test(code))return json(400,{error:'Enter the eight-digit email code'});
   const r=await db.rpc('beezio_giveaway_email_confirm',{p_admin:userId,p_hash:hash(code+secret)});
   return r.error||r.data!==true?json(403,{error:'Code is wrong, expired or exhausted'}):json(200,{message:'Public contact mailbox proof verified; no giveaway entries created.'});
  }
  if(body.action==='add_target'){
   const t=await resolveGiveawayTarget(body).catch(()=>null);
   if(!t)return json(400,{error:'Choose a verified business from its actual directory record.'});
   const r=await db.from('beezio_giveaway_targets').upsert({id:t.id,title:t.title,url:t.url,active:true});return r.error?json(409,{error:'Target not saved'}):json(200,{ok:true,id:t.id});
  }
  if(body.action==='activate'){
   // Two independent owner/operator gates: provider config and explicit production activation authorization.
   if(!configured()||!c.human_verified_at||!c.email_verified_at)return json(409,{error:'Activation locked: actual saved human verification and email delivery proof required'});
   const identity=trim(body.identity),address=trim(body.contactEmail),rules=trim(body.rules);
   if(identity.length<3||address!=='support@beezio.co'||rules.length<500||body.confirmPrize!==true||body.confirmLegal!==true||body.confirmProvider!==true)return json(400,{error:'Confirm actual sponsor, funded prize, approved official rules and tested providers'});
   const r=await db.rpc('beezio_giveaway_activate',{p_admin:userId,p_identity:identity,p_address:address,p_rules:rules});return r.error?json(409,{error:'Activation not completed'}):json(200,{campaign:r.data});
  }
  if(body.action==='notice'||body.action==='fulfill'){
   // Operator sends actual winner email separately; record evidence only after completed delivery/award.
   const reference=trim(body.reference);if(reference.length<8||reference.length>150||body.confirmCompleted!==true)return json(400,{error:'Confirm completed action and record non-secret reference'});
   const r=await db.rpc(body.action==='notice'?'beezio_giveaway_record_notice':'beezio_giveaway_fulfill',{p_admin:userId,p_reference:reference});return r.error?json(409,{error:'Unable to record action'}):json(200,{draw:r.data});
  }
  if(body.action==='alternate'){
   const reason=trim(body.reason),details=trim(body.details);
   if(!draw.data?.winning_ticket||String(body.previous)!==String(draw.data.winning_ticket)||!['ineligible','declined','no_response'].includes(reason)||details.length<12||details.length>500||body.confirmRules!==true)return json(400,{error:'Confirm the prior winner and documented rules-based reason'});
   const old=await db.from('beezio_giveaway_tickets').select('user_id').eq('id',draw.data.winning_ticket).single();
   const exclusions=await db.from('beezio_giveaway_exclusions').select('user_id');
   if(old.error||exclusions.error)return json(503,{error:'Alternate unavailable'});
   const excluded=[...new Set([old.data.user_id,...exclusions.data.map((e:any)=>e.user_id)])];
   const {count,error}=await db.from('beezio_giveaway_tickets').select('id',{count:'exact',head:true}).not('user_id','in','('+excluded.join(',')+')');
   if(error||count===null||count>=2**48)return json(503,{error:'Alternate unavailable'});
   const r=await db.rpc('beezio_giveaway_alternate',{p_admin:userId,p_previous:draw.data.winning_ticket,p_reason:reason,p_details:details,p_random:count?randomInt(count):null});return r.error?json(409,{error:'Alternate not drawn; check the claim window and rules'}):json(200,{draw:r.data});
  }
  if(draw.data)return json(200,{draw:draw.data});
  if(!configured()||c.state!=='scheduled'||Date.now()<Date.parse(c.ends_at))return json(409,{error:'Draw not ready'});
  const {count,error}=await db.from('beezio_giveaway_tickets').select('id',{count:'exact',head:true});
  if(error||count===null||count>=2**48)return json(503,{error:'Draw unavailable'});
  const d=await db.rpc('beezio_giveaway_draw_once',{p_admin:userId,p_random:count?randomInt(count):null});
  return d.error?json(409,{error:'Draw not completed'}):json(200,{draw:d.data});
 }
 if(!open)return json(409,{error:'Giveaway is not open'});
 const rpc=async(name:string,p:Record<string,unknown>)=>{const r=await db.rpc(name,p);if(r.error)return json(409,{error:'Action unavailable; verify eligibility, wait 10 seconds, or try a new action.'});return json(200,{result:r.data});};
 if(body.action==='accept'){
  const name=trim(body.name);
  if(body.eligible!==true||body.acceptRules!==true||body.rules!==c.rules||name.length<1||name.length>80)return json(400,{error:'Accept the current rules and eligibility first'});
  return rpc('beezio_giveaway_accept',{p_user:userId,p_email:user.email,p_name:name,p_rules:c.rules});
 }
 if(body.action==='prepare'){
  const source=trim(body.source),target=trim(body.target),challenge=trim(body.challenge),eventId=trim(body.eventId);
  if(!uuid.test(eventId)||!['share','free_entry'].includes(source)||(source==='share'?!target:!!target))return json(400,{error:'Invalid entry action'});
  if(!await human(challenge))return json(403,{error:'Complete the human verification'});
  let checkedTarget:null|Awaited<ReturnType<typeof resolveGiveawayEntryTarget>>=null;
  if(source==='share'){
   const selected=await resolveGiveawayEntryTarget(body.targetHint||{}).catch(()=>null);
   if(!selected||selected.id!==target)return json(400,{error:'Choose a current published Beezio listing'});
   const saved=await db.from('beezio_giveaway_targets').upsert({id:selected.id,title:selected.title,url:selected.url,active:true});
   if(saved.error)return json(503,{error:'Target temporarily unavailable'});checkedTarget=selected;
  }
  const permit=randomBytes(32).toString('base64url');
  const r=await db.rpc('beezio_giveaway_prepare',{p_user:userId,p_session:session,p_event:eventId,p_source:source,p_target:target||null,p_challenge:hash(challenge),p_permit:hash(permit)});
  return r.error?json(409,{error:'Action unavailable; verify eligibility or wait 10 seconds'}):json(200,{permit,selected:checkedTarget});
 }
 if(body.action==='complete'){
  const permit=trim(body.permit),completion=trim(body.completion);
  if(!/^[A-Za-z0-9_-]{43}$/.test(permit)||!['free_entry','native_share','copy_link'].includes(completion))return json(400,{error:'Invalid completion'});
  const ticket=await db.rpc('beezio_giveaway_complete',{p_user:userId,p_session:session,p_permit:hash(permit),p_completion:completion});
  if(ticket.error)return json(409,{error:'Action unavailable; verify eligibility, wait 10 seconds, or try a new action.'});
  // Email delivery must never invalidate an already-confirmed ticket. A durable reservation
  // before the provider call prevents repeat emails even after a replay or uncertain delivery.
  try {
   const reservation=await db.rpc('beezio_giveaway_reserve_entry_confirmation',{p_user:userId,p_ticket:ticket.data,p_start:c.starts_at});
   if(!reservation.error&&reservation.data===true){
    let accepted=false,providerReference:string|null=null;
    try {
     const sent=await sendTransactionalEmail({
      to:user.email,
      subject:"You're entered in the Beezio $25 giveaway!",
      html:"<h2>Congratulations! You're entered.</h2><p>Your first entry in the Beezio $25 gift card giveaway has been recorded. If you win, Beezio will notify you by email.</p><p>No purchase or sharing is required. <a href='https://beezio.co/giveaways#giveaway-entry'>Official rules and entry status</a>.</p><p>Thank you, Beezio</p>",
      replyTo:'support@beezio.co',
      idempotencyKey:'giveaway-entry-confirmation-'+hash(c.starts_at+':'+userId),
      timeoutMs:6000,
     });
     accepted=sent.sent;providerReference=sent.providerId||null;
    }catch{/* An uncertain send is not retried automatically. */}
    await db.from('beezio_giveaway_entry_confirmations').update({status:accepted?'accepted':'not_confirmed',provider_reference:providerReference}).eq('campaign_start',c.starts_at).eq('user_id',userId);
   }
  }catch{/* Keep ticket confirmation independent of email delivery. */}
  return json(200,{result:ticket.data});
 }
 if(body.action==='cancel'){
  const permit=trim(body.permit);if(!/^[A-Za-z0-9_-]{43}$/.test(permit))return json(400,{error:'Invalid permit'});
  await db.from('beezio_giveaway_permits').update({canceled:true}).eq('permit_hash',hash(permit)).eq('user_id',userId).eq('session_hash',session);return json(200,{ok:true});
 }
 return json(400,{error:'Invalid action'});
 }catch{return json(503,{error:'Giveaway temporarily unavailable'});}
};
