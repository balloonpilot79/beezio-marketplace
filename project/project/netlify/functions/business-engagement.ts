import type {Handler} from '@netlify/functions';
import {createClient} from '@supabase/supabase-js';
import {getAuthedUser,requireEnv} from './_sharedAuth';
import {resolveGiveawayTarget} from './_giveawayTargets';

const businessKey=/^(?:(?:profile|directory):[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|store:[a-z0-9][a-z0-9-]{0,100}|[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}:(?:node|way|relation)-\d{1,20})$/;
const json=(statusCode:number,body:unknown)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},body:JSON.stringify(body)});

export const handler:Handler=async event=>{
 if(event.httpMethod!=='POST')return json(405,{error:'Method not allowed'});
 if(!event.body||event.body.length>14000)return json(400,{error:'Invalid request'});
 let body;try{body=JSON.parse(event.body)}catch{return json(400,{error:'Invalid request'})}
 if(!body||typeof body!=='object')return json(400,{error:'Invalid request'});
 const {action,key,keys,category,page}=body;
 const goodKey=(value:unknown):value is string=>typeof value==='string'&&value.length<=126&&businessKey.test(value);
 if(action==='read'&&(!Array.isArray(keys)||!keys.length||keys.length>60||!keys.every(goodKey)))return json(400,{error:'Invalid businesses'});
 if(action!=='read'&&(!['like','unlike','share'].includes(action)||!goodKey(key)))return json(400,{error:'Invalid reaction'});
 try{
  const url=requireEnv('SUPABASE_URL',['VITE_SUPABASE_URL']);
  const db=createClient(url,requireEnv('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
  const authHeader=event.headers.authorization||event.headers.Authorization||'';
  const {user}=authHeader.startsWith('Bearer ')?await getAuthedUser({supabaseUrl:url,anonKey:requireEnv('SUPABASE_ANON_KEY',['VITE_SUPABASE_ANON_KEY']),authHeader}):{user:null};
  const member=user?.email&&user.email_confirmed_at?user.id:null;
  if(action==='read'){
   const r=await db.rpc('business_engagement_counts',{p_keys:[...new Set(keys)],p_member:member});
   return r.error?json(503,{error:'Counts unavailable'}):json(200,{counts:r.data});
  }
  if(!member)return json(401,{error:'Sign in with a verified email to count your activity.'});
  const [namespace,id]=key.split(':');
  if(namespace==='profile'){
   const response=await fetch('https://beezio.co/.netlify/functions/business-billing-town?id='+encodeURIComponent(id),{signal:AbortSignal.timeout(6000)});
   if(response.status===404)return json(404,{error:'Business unavailable'});
   if(!response.ok)return json(503,{error:'Business directory unavailable'});
   const {business}=await response.json();
   if(business?.id!==id)return json(404,{error:'Business unavailable'});
  }else if(namespace==='store'||namespace==='directory'){
   const response=await fetch('https://beezio.co/.netlify/functions/public-stores',{signal:AbortSignal.timeout(6000)});
   if(!response.ok)return json(503,{error:'Business directory unavailable'});
   const payload=await response.json();
   if(!Array.isArray(payload.stores)||!payload.stores.some((row:{slug:string;storePath:string;listingId?:string})=>namespace==='store'?row.slug===id&&row.storePath==='/store/'+id:row.listingId===key))return json(404,{error:'Business unavailable'});
  }else{
   const target=await resolveGiveawayTarget({market:namespace,listing:id,category,page}).catch(()=>null);
   if(!target||target.id!==key)return json(404,{error:'Business unavailable'});
  }
  const r=await db.rpc('business_engagement_save',{p_key:key,p_member:member,p_action:action});
  return r.error||!r.data?.length?json(503,{error:'Could not save reaction'}):json(200,{counts:r.data});
 }catch{return json(503,{error:'Business activity temporarily unavailable'})}
};
