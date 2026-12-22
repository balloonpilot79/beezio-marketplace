import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import type { Handler } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { createHmac } from 'node:crypto';
import { requireEnv } from './_sharedAuth';
import { sendTransactionalEmail } from './_lib/email';

const json=(statusCode:number,body:unknown)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body:JSON.stringify(body)});
const trim=(v:unknown)=>typeof v==='string'?v.trim():'';
const unavailable=()=>json(503,{error:'Email verification is temporarily unavailable. Please try again later.'});

/** Only sends a requested verification code, never an entry. Existing accounts are not changed. */
export const handler:Handler=async event=>{
 try{
  if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed'});
  if(!NATIONAL_GIVEAWAY_PUBLIC_ACTIVE)return json(409,{error:'Giveaway entries are closed.'});
  // Preview deploys cannot create production users or send real verification mail.
  if(process.env.BEEZIO_GIVEAWAY_EMAIL_ENABLED!=='1'||new URL(event.rawUrl).origin!=='https://beezio.co'||event.headers.origin!=='https://beezio.co')return json(403,{error:'Email verification is available on the live Beezio site only.'});
  if(!event.body||event.body.length>5000)return json(400,{error:'Invalid request'});
  let body:any;try{body=JSON.parse(event.body)}catch{return json(400,{error:'Invalid request'})}
  const email=trim(body?.email).toLowerCase(),challenge=trim(body?.challenge);
  if(email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||body?.consent!==true||!challenge||challenge.length>2048)return json(400,{error:'Enter your email, accept the account terms and complete the human check.'});
  const host=trim(process.env.GIVEAWAY_TURNSTILE_HOSTNAME),turnSecret=trim(process.env.GIVEAWAY_TURNSTILE_SECRET);
  if(process.env.GIVEAWAY_LAUNCH_ENABLED==='0'||host!=='beezio.co'||!turnSecret||!trim(process.env.RESEND_API_KEY))return unavailable();
  const ip=trim(event.headers['x-nf-client-connection-ip']);
  if(!ip||ip.length>128)return unavailable();
  const dbSecret=requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const db=createClient(requireEnv('SUPABASE_URL',['VITE_SUPABASE_URL']),dbSecret,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:campaign,error}=await db.from('beezio_giveaway_campaign').select('state,starts_at,ends_at').eq('id','discover-local').single();
  if(error||!campaign)return unavailable();
  if(campaign.state!=='scheduled'||Date.now()<Date.parse(campaign.starts_at)||Date.now()>=Date.parse(campaign.ends_at))return json(409,{error:'Giveaway entries are not open.'});
  const check=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:turnSecret,response:challenge,remoteip:ip}),signal:AbortSignal.timeout(8000)});
  if(!check.ok)return unavailable();
  const proof=await check.json();
  if(proof.success!==true||proof.hostname!==host||proof.action!=='giveaway_email')return json(403,{error:'Complete a fresh human check.'});
  const hash=(kind:string,v:string)=>createHmac('sha256',dbSecret).update(kind+':'+v).digest('hex');
  const reserved=await db.rpc('beezio_reserve_giveaway_email',{p_email_hash:hash('email',email),p_ip_hash:hash('ip',ip)});
  if(reserved.error)return unavailable();
  if(reserved.data!==true)return json(429,{error:'Email requests are limited. Please wait before requesting another code.'});
  // Only the admin API can set app_metadata. Never take role/metadata from the caller.
  const created=await db.auth.admin.createUser({email,email_confirm:false,user_metadata:{role:'buyer'},app_metadata:{beezio_giveaway_only:true}});
  if(created.error&&!['email_exists','user_already_exists'].includes(created.error.code||''))return unavailable();
  const generated=await db.auth.admin.generateLink({type:'magiclink',email});
  const code=generated.data?.properties?.email_otp;
  if(generated.error||typeof code!=='string'||!/^[0-9]{6,10}$/.test(code))return unavailable();
  const mail=await sendTransactionalEmail({to:email,subject:'Your Beezio giveaway verification code',html:'<h2>Verify your email</h2><p>Enter this one-time code on the Beezio giveaway page:</p><p style="font-size:28px;font-weight:bold;letter-spacing:3px">'+code+'</p><p>This verifies your email. It does not enter the giveaway. Finish the entry on Beezio. If you did not request this code, ignore this email.</p>',replyTo:'support@beezio.co',timeoutMs:6000});
  return mail.sent?json(200,{sent:true}):unavailable();
 }catch{return unavailable()}
};
