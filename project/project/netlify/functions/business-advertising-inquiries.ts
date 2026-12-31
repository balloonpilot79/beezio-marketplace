import type { Handler } from '@netlify/functions';
import { assertEmailVerified,getAuthedUser } from './_lib/auth';
import { reply } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';
import { inquiryFields,inquiryId,inquiryStatus,inquiryTransition,validateInquiry } from '../../shared/advertisingInquiry';

export const handler:Handler=async event=>{
  if(process.env.BEEZIO_ADVERTISING_INQUIRIES_ENABLED!=='true')return reply(503,{error:'Advertising inquiry scheduling is not enabled.'});
  const action=event.queryStringParameters?.action||'';
  if(!((event.httpMethod==='GET'&&['mine','review'].includes(action))||
    (event.httpMethod==='POST'&&['submit','status'].includes(action))))return reply(405,{error:'Unsupported inquiry action.'});
  const header=event.headers.authorization||event.headers.Authorization||'';
  if(!/^Bearer\s+\S+$/i.test(header))return reply(401,{error:'Sign in with your business account.'});
  try{
    const {user}=await getAuthedUser(header);
    if(!user||user.is_anonymous)return reply(401,{error:'Sign in with your business account.'});
    assertEmailVerified(user);
    const db=createSupabaseAdmin();
    const roles=await db.from('user_roles').select('role').eq('user_id',user.id).eq('is_active',true);
    if(roles.error)throw roles.error;
    const admin=roles.data?.some(r=>r.role==='admin');
    const seller=roles.data?.some(r=>r.role==='seller');
    if((action==='review'||action==='status')?!admin:!(seller||admin))
      return reply(403,{error:'Authorized business access is required.'});
    if(event.httpMethod==='GET'){
      const page=Number(event.queryStringParameters?.page||'0');
      if(!Number.isSafeInteger(page)||page<0||page>1000)return reply(400,{error:'Invalid page.'});
      const review=action==='review', filter=event.queryStringParameters?.status;
      if(filter&&!inquiryStatus(filter))return reply(400,{error:'Invalid status.'});
      let q=db.from('business_advertising_inquiries').select(inquiryFields+(review?',contact_email':''));
      if(!review)q=q.eq('owner_user_id',user.id);
      if(review&&filter)q=q.eq('status',filter);
      const {data,error}=await q.order('created_at',{ascending:review}).order('id').range(page*25,page*25+25);
      if(error)throw error;
      return reply(200,{inquiries:(data||[]).slice(0,25),more:(data||[]).length>25});
    }
    let body:Record<string,unknown>;
    try {
      if(!event.body||event.isBase64Encoded||event.body.length>5000)throw Error();
      body=JSON.parse(event.body);
      if(!body||typeof body!=='object'||Array.isArray(body))throw Error();
    }catch{return reply(400,{error:'Invalid inquiry.'});}
    if(!inquiryId(body.id))return reply(400,{error:'Invalid inquiry ID.'});
    if(action==='submit'){
      let details;
      try{details=validateInquiry(body);}catch(error){return reply(400,{error:(error as Error).message});}
      const {data,error}=await db.rpc('submit_business_advertising_inquiry',{p_id:body.id,p_owner:user.id,p_email:user.email,p_details:details});
      if(error?.message==='INQUIRY_LIMIT')return reply(429,{error:'You have reached the inquiry limit. Please wait for your current requests to be reviewed.'});
      if(error?.code==='23505')return reply(409,{error:'This request ID is unavailable. Please start a new inquiry.'});
      if(error)throw error;
      return reply(201,{id:data});
    }
    if(!inquiryStatus(body.expected_status)||!inquiryStatus(body.status)||!inquiryTransition(body.expected_status,body.status))
      return reply(400,{error:'Choose a valid inquiry status transition.'});
    const {data,error}=await db.from('business_advertising_inquiries').update({status:body.status,reviewed_by:user.id,updated_at:new Date().toISOString()})
      .eq('id',body.id).eq('status',body.expected_status).select('id').maybeSingle();
    if(error)throw error;
    return data?reply(200,{id:data.id,status:body.status}):reply(409,{error:'This inquiry changed. Refresh the queue and try again.'});
  }catch(error){
    if((error as {statusCode?:number})?.statusCode===403)return reply(403,{error:'Verify your account email before submitting or reviewing advertising inquiries.'});
    return reply(503,{error:'Advertising inquiries are temporarily unavailable. No payment or booking was made.'});
  }
};
