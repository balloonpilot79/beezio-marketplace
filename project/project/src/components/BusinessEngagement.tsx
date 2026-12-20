import {useEffect,useState} from 'react';
import {Heart} from 'lucide-react';
import {supabase} from '../lib/supabase';

type Target={key:string;category?:string;page?:string};
type Counts={key:string;likes:number;shares:number;liked:boolean};
type Observer=(value?:Counts)=>void;
const observers=new Map<string,Set<Observer>>();
const pending=new Set<string>();
let timer:ReturnType<typeof setTimeout>|undefined;
const endpoint='/.netlify/functions/business-engagement';

export function businessEngagementTarget(value:string):Target|undefined{
 try{
  const url=new URL(value,'https://beezio.co');
  if(url.origin!=='https://beezio.co'||url.username||url.password)return;
  const profile=/^\/local-business\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/.exec(url.pathname);
  if(profile)return {key:'profile:'+profile[1]};
  const directory=url.searchParams.get('business');
  if(url.pathname==='/stores'&&directory&&/^directory:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(directory))return {key:directory};
  const store=/^\/store\/([a-z0-9][a-z0-9-]{0,100})\/?$/.exec(url.pathname);
  if(store)return {key:'store:'+store[1]};
  const listing=/^\/directory\/([a-z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/((?:node|way|relation)-\d{1,20})\/?$/.exec(url.pathname);
  if(listing)return {key:listing[2]+'-'+listing[1]+':'+listing[3],category:url.searchParams.get('category')||undefined,page:url.searchParams.get('page')||undefined};
 }catch{/* Non-business URLs do not have counts. */}
}

async function request(body:object,token?:string){
 const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 if(!response.ok)throw Error(response.status===401?'Verify your email to count your activity.':'Business activity temporarily unavailable.');
 return (await response.json()).counts as Counts[];
}
async function sessionToken(){return (await supabase.auth.getSession()).data.session?.access_token;}
function publish(value:Counts){for(const observe of observers.get(value.key)||[])observe(value);}
function queue(key:string){
 pending.add(key);
 if(timer)return;
 timer=setTimeout(async()=>{
  timer=undefined;
  const keys=[...pending].filter(key=>observers.has(key));pending.clear();
  if(!keys.length)return;
  const token=await sessionToken().catch(()=>undefined);
  for(let i=0;i<keys.length;i+=60){
   const batch=keys.slice(i,i+60);
   try{(await request({action:'read',keys:batch},token)).forEach(publish);}
   catch{for(const k of batch)for(const observe of observers.get(k)||[])observe(undefined);}
  }
 },35);
}
async function save(target:Target,action:'like'|'unlike'|'share',token:string){
 const [result]=await request({action,...target},token);
 if(!result)throw Error('Could not save business activity.');
 publish(result);
 // A claimed directory listing and its storefront may both be visible.
 const type=target.key.split(':')[0].replace(/-[a-z]{2}$/,'');
 for(const key of observers.keys())if(key!==target.key&&key.split(':')[0].replace(/-[a-z]{2}$/,'')!==type)queue(key);
}
export async function countBusinessShare(url:string){
 const target=businessEngagementTarget(url);
 if(!target)return;
 try{const token=await sessionToken();if(token)await save(target,'share',token);}
 catch{/* Never block someone from sharing. */}
}

export default function BusinessEngagement({url,title}:{url:string;title:string}){
 const target=businessEngagementTarget(url),key=target?.key;
 const [counts,setCounts]=useState<Counts>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!key)return;
  const group=observers.get(key)||new Set<Observer>();
  group.add(setCounts);observers.set(key,group);queue(key);
  return ()=>{group.delete(setCounts);if(!group.size)observers.delete(key);};
 },[key]);
 if(!target)return null;
 const count=counts?.key===key?counts:undefined;
 return <div className="business-engagement mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-700" aria-label={title+' lifetime activity'}>
  <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 font-semibold hover:bg-rose-50 focus-visible:outline disabled:opacity-60"
   aria-pressed={!!count?.liked} aria-label={(count?.liked?'Unlike ':'Like ')+title+(count?' ('+count.likes+' '+(count.likes===1?'like':'likes')+')':'')}
   disabled={busy} onClick={async()=>{
    setBusy(true);setError('');
    try{
     const token=await sessionToken();
     if(!token){
      const next=window.location.pathname+window.location.search;
      window.location.assign('/auth/login?next='+encodeURIComponent(next));return;
     }
     await save(target,count?.liked?'unlike':'like',token);
    }catch(e){setError(e instanceof Error?e.message:'Could not save your like.');}
    finally{setBusy(false);}
   }}><Heart size={16} className={count?.liked?'fill-rose-600 text-rose-600':''} aria-hidden="true"/>{count ? count.likes+' '+(count.likes===1?'like':'likes') : 'Like'}</button>
  <span title="Verified Beezio accounts that copied this share link or shared from Beezio. External posts are not counted.">{count?count.shares+' '+(count.shares===1?'share':'shares'):'Shares: —'}</span>
  {error&&<span role="status" className="text-red-700">{error}</span>}
 </div>;
}
