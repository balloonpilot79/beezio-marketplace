import type { Handler } from '@netlify/functions';
import { assertEmailVerified, getAuthedUser } from './_lib/auth';
import { createSupabaseAdmin } from './_lib/supabase';
import { isUuid } from './_lib/directoryClaims';
import { reply } from './_lib/following';
import { chamberBenefitMonth, normalizeChamberCode } from '../../shared/chamberWelcomePolicy';

class ChamberError extends Error { constructor(public status: number, message: string) {super(message);} }
function input(value: unknown, min: number, max: number, label: string) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length < min || v.length > max) throw new ChamberError(400, 'Enter a valid ' + label + '.');
  return v;
}
function https(value: unknown, max: number, label: string) {
  const v=input(value,9,max,label); let url: URL;
  try {url=new URL(v);} catch {throw new ChamberError(400,'Enter a valid HTTPS '+label+'.');}
  if(url.protocol!=='https:' || !url.hostname || url.username || url.password) throw new ChamberError(400,'Enter a valid HTTPS '+label+'.');
  return url.href;
}
function uuid(value: unknown) {
  if(!isUuid(value)) throw new ChamberError(400,'Invalid record.');
  return value;
}
function action(value: unknown, options: readonly string[]) {
  if(typeof value!=='string'||!options.includes(value)) throw new ChamberError(400,'Invalid action.');
  return value;
}
const memberFields='business_id,claim_id,partner_id,city,state,status';
const partnerFields='id,name,city,state,status,website,code';
export const handler: Handler = async event => {
 if(process.env.BEEZIO_CHAMBER_PARTNERSHIPS!=='true') return reply(503,{error:'The chamber program is not accepting applications yet.'});
 try {
  const header=event.headers.authorization||event.headers.Authorization||'';
  if(!header.startsWith('Bearer ')) throw new ChamberError(401,'Sign in to continue.');
  const {user}=await getAuthedUser(header);
  if(!user) throw new ChamberError(401,'Sign in again to continue.');
  assertEmailVerified(user);
  const db=createSupabaseAdmin();
  const operation=event.queryStringParameters?.action||'mine';
  const admin=await db.rpc('chamber_is_admin',{p_user:user.id});
  if(admin.error) throw admin.error;
  const isAdmin=admin.data===true;
  if(operation==='mine' && event.httpMethod==='GET'){
   const now=new Date(),benefitMonth=chamberBenefitMonth(now);
   const [partners,members,claims,redemptions]=await Promise.all([
    db.from('chamber_partners').select(partnerFields).eq('applicant_id',user.id).order('created_at',{ascending:false}).limit(100),
    db.from('chamber_memberships').select(memberFields).eq('owner_user_id',user.id).limit(100),
    db.from('directory_business_claims').select('id,business:directory_crm_businesses(listing)').eq('claimant_id',user.id).eq('status','approved').limit(100),
    db.from('chamber_redemptions').select('business_id,placement,promotion_id,starts_at,ends_at,benefit_month').eq('owner_user_id',user.id).or(`benefit_month.eq.${benefitMonth},ends_at.gt.${now.toISOString()}`).order('starts_at',{ascending:false}).limit(400)
   ]);
   for(const result of [partners,members,claims,redemptions]) if(result.error) throw result.error;
   return reply(200,{partners:partners.data,members:members.data,claims:claims.data,redemptions:redemptions.data,benefitMonth,isAdmin});
  }
  if(operation==='review' && event.httpMethod==='GET'){
   if(!isAdmin) throw new ChamberError(403,'Admin access required.');
   const offset=Number(event.queryStringParameters?.offset||0);
   if(!Number.isSafeInteger(offset)||offset<0||offset>10000) throw new ChamberError(400,'Invalid page.');
   const [p,m]=await Promise.all([
    db.from('chamber_partners').select(partnerFields+',contact_email,review_note').order('created_at',{ascending:false}).range(offset,offset+49),
    db.from('chamber_memberships').select(memberFields+',review_note,business:directory_crm_businesses(listing),partner:chamber_partners(name)').order('created_at',{ascending:false}).range(offset,offset+49)
   ]);
   if(p.error) throw p.error; if(m.error) throw m.error;
   return reply(200,{partners:p.data,members:m.data});
  }
  if(event.httpMethod!=='POST') return reply(405,{error:'Method not allowed.'});
  let b: Record<string,unknown>;
  try{if(!event.body||event.body.length>5000) throw new Error();b=JSON.parse(event.body);if(!b||typeof b!=='object'||Array.isArray(b)) throw new Error();}
  catch{throw new ChamberError(400,'Invalid request.');}
  if(operation==='apply'){
   const state=input(b.state,2,2,'state').toUpperCase();
   if(!/^[A-Z]{2}$/.test(state)) throw new ChamberError(400,'Enter a two-letter state.');
   if(b.authorized!==true) throw new ChamberError(400,'Confirm you represent the chamber.');
   const r=await db.rpc('chamber_apply',{p_owner:user.id,p_name:input(b.name,3,160,'chamber name'),p_city:input(b.city,1,160,'city'),p_state:state,p_website:https(b.website,500,'official website'),p_email:user.email});
   if(r.error) throw r.error; return reply(200,{id:r.data});
  }
  if(operation==='join'){
   const code=typeof b.code==='string' && normalizeChamberCode(b.code);
   if(!code || !/^CH-[A-F0-9]{32}$/.test(code)) throw new ChamberError(400,'Enter the chamber invitation code.');
   const r=await db.rpc('chamber_request_membership',{p_owner:user.id,p_claim:uuid(b.claim),p_code:code});
   if(r.error) throw r.error; return reply(200,{id:r.data});
  }
  if(operation==='redeem'){
   const month=input(b.benefitMonth,10,10,'benefit month');
   if(month!==chamberBenefitMonth()) throw new ChamberError(409,'The benefit month changed; refresh and try again.');
   const r=await db.rpc('chamber_redeem',{p_owner:user.id,p_business:uuid(b.business),p_placement:action(b.placement,['daily_deal','featured']),p_title:input(b.title,1,150,'title'),p_description:input(b.description,1,1000,'description'),p_image:https(b.image,1000,'photo URL'),p_benefit_month:month});
   if(r.error) throw r.error; return reply(200,{id:r.data});
  }
  if(operation==='review-partner'||operation==='review-member'){
   if(!isAdmin) throw new ChamberError(403,'Admin access required.');
   const note=input(b.note,12,1500,'verification note');
   const r=operation==='review-partner'
    ? await db.rpc('chamber_review_partner',{p_id:uuid(b.id),p_reviewer:user.id,p_action:action(b.action,['activate','pause','reject','rotate']),p_note:note})
    : await db.rpc('chamber_review_membership',{p_business:uuid(b.id),p_reviewer:user.id,p_action:action(b.action,['verify','reject','revoke']),p_note:note});
   if(r.error) throw r.error; return reply(200,{status:r.data});
  }
  return reply(404,{error:'Unknown action.'});
 } catch(e){
  if(e instanceof ChamberError) return reply(e.status,{error:e.message});
  const error=e as {code?:string;statusCode?:number;message?:string};
  if(error.code==='P0001') return reply(409,{error:error.message||'This operation is unavailable.'});
  if(error.code==='P0002') return reply(404,{error:'Record unavailable.'});
  if(error.code==='23505') return reply(409,{error:'A matching chamber record already exists.'});
  if(error.statusCode===401||error.statusCode===403||error.code==='42501') return reply(403,{error:'Authorized, verified access is required.'});
  console.error('Chamber partnership operation failed',error.code||error.statusCode||'unknown');
  return reply(503,{error:'Chamber service is temporarily unavailable. No charge was created.'});
 }
};
