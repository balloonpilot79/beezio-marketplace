import type { Handler } from '@netlify/functions';
import { extractAuthHeader,getAuthedUser,requireAdmin,requireAuthenticatedProfile } from './_lib/auth';
import { reply,unwrap } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';
import { localGiveawayId,localGiveawayOpen,type LocalCampaign } from '../../shared/localBusinessGiveaway';
const publicClaim='id,business_name,store_slug,city,state,prize_cents,image_path';
const publicCampaign='claim_id,rules,starts_at,ends_at,drawn_at';
const adminCampaign=publicCampaign+',winner_entry_id,entry_count,notified_at,fulfilled_at,fulfillment_ref';
const bucket='business-giveaway-artwork';
const trim=(x:unknown)=>typeof x==='string'?x.trim():'';
const config=()=>({site:trim(process.env.GIVEAWAY_TURNSTILE_SITE_KEY),secret:trim(process.env.GIVEAWAY_TURNSTILE_SECRET),host:trim(process.env.GIVEAWAY_TURNSTILE_HOSTNAME)});
const configured=()=>{const c=config();return !!(c.site&&c.secret&&c.host==='beezio.co');};
async function human(proof:unknown) {
 const c=config(),token=trim(proof);
 if(!configured()||!token||token.length>2048)return false;
 const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
  method:'POST',body:new URLSearchParams({secret:c.secret,response:token}),signal:AbortSignal.timeout(10000),
 });
 if(!response.ok)return false;
 const result=await response.json();
 return result.success===true&&result.hostname===c.host&&result.action==='local_giveaway_entry';
}
const errors:Record<string,[number,string]>={
 missing:[404,'This giveaway is not available.'],closed:[409,'Entries are closed.'],
 past:[409,'The requested end date has already passed.'],already:[409,'Already published; the official rules are locked.'],
 rules:[409,'Reload and read the current official rules before entering.'],ineligible:[403,'The sponsor and organizer cannot enter.'],
 not_closed:[409,'Wait until entries close before drawing.'],no_winner:[409,'No winner to update.'],
 not_notified:[409,'Record the actual winner notification first.'],invalid:[400,'Check the information and try again.'],
};
const result=(out:unknown)=>{const error=errors[String(out)];return error?reply(error[0],{error:error[1]}):reply(200,{status:out});};

export const handler:Handler=async event=>{
 if(!['GET','POST'].includes(event.httpMethod))return reply(405,{error:'Method not allowed.'});
 if(process.env.BEEZIO_BUSINESS_GIVEAWAY_PUBLIC_ENABLED!=='true')return reply(503,{error:'Local giveaway publishing is not enabled.'});
 try{
  const db=createSupabaseAdmin(), query=event.queryStringParameters||{};
  if(event.httpMethod==='GET'){
   if(query.view==='mine'){
    if(!localGiveawayId(query.id))return reply(400,{error:'Invalid giveaway.'});
    const {userId}=await requireAuthenticatedProfile(event);
    const entry=await unwrap(db.from('business_giveaway_entries').select('id').eq('claim_id',query.id).eq('user_id',userId).maybeSingle());
    if(!entry)return reply(200,{entered:false});
    const c=await unwrap(db.from('business_giveaway_campaigns').select('winner_entry_id,fulfilled_at').eq('claim_id',query.id).maybeSingle());
    const winner=c?.winner_entry_id===entry.id;
    return reply(200,{entered:true,winner,fulfilled:winner&&!!c?.fulfilled_at});
   }
   if(query.view==='admin'){
    await requireAdmin(event);
    if(!localGiveawayId(query.id))return reply(400,{error:'Invalid giveaway.'});
    const c=await unwrap(db.from('business_giveaway_campaigns').select(adminCampaign).eq('claim_id',query.id).maybeSingle());
    let winnerEmail:string|null=null;
    if(c?.winner_entry_id && query.contact==='1'){
     const entry=await unwrap(db.from('business_giveaway_entries').select('user_id').eq('claim_id',query.id).eq('id',c.winner_entry_id).single());
     if(entry){
      const {data,error}=await db.auth.admin.getUserById(entry.user_id);
      if(error)throw error;
      winnerEmail=data.user?.email_confirmed_at?data.user.email||null:null;
     }
    }
    return reply(200,{campaign:c,winnerEmail});
   }
   if(query.id){
    if(!localGiveawayId(query.id))return reply(404,{error:'Giveaway not found.'});
    const c=await unwrap(db.from('business_giveaway_campaigns').select(publicCampaign).eq('claim_id',query.id).maybeSingle());
    if(!c)return reply(404,{error:'Giveaway not found or not yet approved.'});
    const claim=await unwrap(db.from('business_giveaway_claims').select(publicClaim).eq('id',query.id).single());
    if(!claim)return reply(404,{error:'Giveaway not found.'});
    const {image_path,...fields}=claim;
    const artwork=(await db.storage.from(bucket).createSignedUrl(image_path,3600)).data?.signedUrl||null;
    return reply(200,{giveaway:{...fields,artwork,campaign:c},siteKey:localGiveawayOpen(c as LocalCampaign)&&configured()?config().site:null});
   }
   const now=new Date().toISOString();
   const rawPage=query.page||'1', city=trim(query.city);
   if(!/^\d{1,5}$/.test(rawPage)||Number(rawPage)<1||city.length>80)return reply(400,{error:'Invalid town or page.'});
   const first=(Number(rawPage)-1)*24;
   let q=db.from('business_giveaway_campaigns').select('claim_id,ends_at,business_giveaway_claims!inner('+publicClaim+')')
    .lte('starts_at',now).gt('ends_at',now).is('drawn_at',null);
   if(city)q=q.ilike('business_giveaway_claims.city',city.replace(/[\\%_]/g,m=>'\\'+m));
   const rows=await unwrap(q.order('ends_at').order('claim_id').range(first,first+24));
   const giveaways=await Promise.all((rows||[]).slice(0,24).map(async row=>{
    const claim=row.business_giveaway_claims as unknown as {image_path:string;id:string} & Record<string,unknown>;
    const {image_path,...fields}=claim;
    return {...fields,ends_at:row.ends_at,artwork:(await db.storage.from(bucket).createSignedUrl(image_path,3600)).data?.signedUrl||null};
   }));
   return reply(200,{giveaways,more:(rows?.length||0)>24});
  }
  if(!event.body||event.isBase64Encoded||event.body.length>60000)return reply(400,{error:'Invalid request.'});
  let body:Record<string,unknown>;
  try{body=JSON.parse(event.body);if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return reply(400,{error:'Invalid request.'});}
  if(!localGiveawayId(body.id))return reply(400,{error:'Invalid giveaway.'});
  if(body.action==='enter'){
   const auth=extractAuthHeader(event);
   if(!auth)return reply(401,{error:'Sign in to enter.'});
   const {user}=await getAuthedUser(auth);
   if(!user?.email||!user.email_confirmed_at||user.is_anonymous)return reply(403,{error:'Verify your email before entering.'});
   const rules=trim(body.rules);
   if(body.eligible!==true||body.accepted!==true||!rules||rules.length>12000)return reply(400,{error:'Read the official rules and confirm your eligibility.'});
   const existing=await unwrap(db.from('business_giveaway_entries').select('id').eq('claim_id',body.id).eq('user_id',user.id).maybeSingle());
   if(existing)return result('entered');
   if(!await human(body.proof))return reply(400,{error:'Complete the human check and try again.'});
   const owner=await unwrap(db.rpc('following_profile',{owner:user.id}));
   return result(await unwrap(db.rpc('enter_business_giveaway',{claim:body.id,entrant:user.id,entrant_profile:owner||user.id,accepted_rules:rules})));
  }
  const {userId}=await requireAdmin(event);
  if(body.action==='approve'){
   if(!configured())return reply(503,{error:'Human verification is not configured.'});
   const rules=trim(body.rules);
   if(body.confirm!==true||rules.length<80||rules.length>12000)return reply(400,{error:'Confirm the prize, artwork and reviewed official rules first.'});
   return result(await unwrap(db.rpc('approve_business_giveaway',{claim:body.id,approved_rules:rules,reviewer:userId})));
  }
  if(body.confirm===true&&['draw','notice','fulfill'].includes(String(body.action)))
   return result(await unwrap(db.rpc('finish_business_giveaway',{claim:body.id,step:body.action,ref:trim(body.reference)||null})));
  return reply(400,{error:'Unsupported action.'});
 }catch(error){
  const status=(error as {statusCode?:number})?.statusCode||500;
  return reply(status,{error:status===401?'Sign in to continue.':status===403?'Access denied.':'Giveaway temporarily unavailable. Try again.'});
 }
};
