import {supportedLocalShareUrl} from '../../shared/localShareCard';
import {sharedProductId} from '../../shared/productShareMetadata';
export type GiveawayHint=Record<string,string>;
export type GiveawayTarget={id:string;title:string;url:string;market:string};
export type GiveawayData={open:boolean;siteKey:string|null;campaign:{rules:string;starts_at:string;ends_at:string;state:string};selected:GiveawayTarget|null;targets:GiveawayTarget[]};
const hintKeys=['market','store','listing','category','page','event','deal','product'] as const;
export const giveawayHint=(search:string):GiveawayHint=>Object.fromEntries(hintKeys.flatMap(k=>{const v=new URLSearchParams(search).get(k);return v?[[k,v]]:[];}));
export const hasGiveawayHint=(h:GiveawayHint)=>['store','listing','event','deal','product'].some(k=>!!h[k]);
export function giveawayShareHint(url:string,market=''):GiveawayHint{
 if(!supportedLocalShareUrl(url))return {};
 const u=new URL(url,'https://beezio.co'),p=u.pathname.split('/').filter(Boolean);
 const product=sharedProductId(u.pathname);
 if(product)return {product};
 const scoped=p[0]==='directory'?p[2]+'-'+p[1]:market;
 const h:GiveawayHint=scoped?{market:scoped}:{};
 if(p[0]==='store'&&p.length===2)h.store=p[1];
 else if(p[0]==='directory'&&/^(node|way|relation)-/.test(p[3])){
  h.listing=p[3];for(const k of ['category','page']){const v=u.searchParams.get(k);if(v)h[k]=v;}
 }else if(p[0]==='directory'&&p[3]==='events')h.event=p[4];
 else if(p[0]==='directory'&&p[3]==='deals')h.deal=p[4];
 else if(p[0]==='events')h.event=p[1];
 else if(p[0]==='deals')h.deal=p[1];
 return h;
}
export function giveawayEntryHref(h:GiveawayHint={}){const p=new URLSearchParams(h);return '/giveaways'+(p.size?'?'+p:'')+'#giveaway-entry';}
export class GiveawayApiError extends Error{constructor(message:string,public status:number){super(message);}}
export async function requestGiveaway(body?:Record<string,unknown>,token?:string,hint:GiveawayHint={}){
 const ep='/.netlify/functions/discover-giveaway',q=new URLSearchParams(hint);
 const r=await fetch(body?ep:ep+(q.size?'?'+q:''),{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
 let d:any;try{d=await r.json();}catch{throw new GiveawayApiError('Giveaway temporarily unavailable',r.status);}
 if(!r.ok)throw new GiveawayApiError(d.error||'Giveaway unavailable',r.status);return d;
}
export async function recordGiveawayEntry({source,target,challenge,token,hint,eventId,call=requestGiveaway}:{source:'share'|'free_entry';target?:GiveawayTarget|null;challenge:string;token:string;hint:GiveawayHint;eventId:string;call?:typeof requestGiveaway}){
 if(!challenge||!token||source==='share'&&!target)throw Error('Verify your email and complete the human check first');
 const r=await call({action:'prepare',eventId,source,target:source==='share'?target?.id:'',challenge,targetHint:hint},token);
 const permit=r.permit;if(typeof permit!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(permit))throw Error('No entry permission returned');
 const complete=()=>call({action:'complete',permit,completion:source==='share'?'copy_link':'free_entry'},token);
 // If transport fails after the commit, replaying this same permit is idempotent.
 let result:any;try{result=await complete();}catch(e){if(e instanceof GiveawayApiError&&e.status<500){await call({action:'cancel',permit},token).catch(()=>{});throw e;}try{result=await complete();}catch{throw Error('Ticket could not be confirmed. Check your ticket count before trying again.');}}
 if(result?.result==null)throw Error('Ticket could not be confirmed. Check your ticket count before trying again.');
 return result.result;
}
