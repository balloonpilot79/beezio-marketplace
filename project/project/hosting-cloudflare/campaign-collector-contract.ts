import { canonicalCampaignEdition, validCampaignId, type CampaignSignal, type TownEdition } from '../shared/campaignObservation';

// Deliberately no fetch handler, no deployed binding and no production config.
// Both admission and durable replay protection are mandatory dependencies.
export const CAMPAIGN_COLLECTOR_LIMITS = { batch:8, maxRequestsPerUtcDay:2000, acceptedPerUtcDay:2000, maxTicketMs:300000 } as const;
const sites = new Set(['https://beezio.co','https://www.beezio.co']);
type RequestOrigin = { origin:string; hostOrigin:string; secFetchSite:string };
export type PublishedPlacement = { id:string; placement:string; city:string; state:string; starts_at:string; ends_at:string; cancelled?:boolean };
type ScopeRecord = TownEdition & { townName:string };
type Permission = {
  // Must be backed by the deployment's verified pre-Worker/edge quota admission,
  // before any public route is enabled. It cannot be substituted with a per-isolate counter.
  reserve: (day:string, operation:'issue'|'record', units:number)=>Promise<boolean>;
};
type Registry = {
  // Adapter must read trusted published state-index manifest and official
  // public_directory_promotions view. No caller-supplied URL or credentials.
  town: (edition:TownEdition)=>Promise<ScopeRecord|null>;
  placements: (ids:readonly string[], edition:TownEdition)=>Promise<readonly PublishedPlacement[]>;
};
export type TicketData = TownEdition & { promotionId:string; nonce:string; issuedAt:number; expiresAt:number; origin:string };
export type AcceptedCampaignEvent = TownEdition & { promotionId:string; nonce:string; event:CampaignSignal; day:string; expiresAt:number };
export type CollectorStore = {
  // Must atomically enforce unique nonce/event and the global accepted-day cap,
  // within the same transaction as aggregate increments. Never store request identity.
  consumeBatch: (events:readonly AcceptedCampaignEvent[], maxAccepted:number)=>Promise<number>;
};
type RuntimeOptions = { enabled?:boolean; key:CryptoKey; registry:Registry; admission:Permission; store:CollectorStore; now?:()=>number };
const text=new TextEncoder();
const decoder=new TextDecoder();
const dayOf=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const nextMidnight=(now:number)=>Math.floor(now/86400000)*86400000+86400000;
const normalized=(name:string)=>name.trim().replace(/\s+/g,' ').toLowerCase();
const isSameOrigin=(origin:RequestOrigin)=>sites.has(origin.hostOrigin)&&origin.origin===origin.hostOrigin&&origin.secFetchSite==='same-origin';
const strictKeys=(value:unknown, keys:readonly string[])=>Boolean(value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value as object,key)));
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unb64=(value:string)=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),ch=>ch.charCodeAt(0));

export async function campaignTicketKey(secret:Uint8Array):Promise<CryptoKey>{
  if(secret.byteLength<32)throw new Error('Campaign collector signing key too short.');
  return crypto.subtle.importKey('raw',new Uint8Array(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
function active(row:PublishedPlacement,scope:ScopeRecord,now:number) {
  return validCampaignId(row.id)&&row.placement==='daily_deal'&&row.cancelled===false &&
    row.state===scope.state&&typeof row.city==='string'&&normalized(row.city)===normalized(scope.townName)&&
    Date.parse(row.starts_at)<=now&&Date.parse(row.ends_at)>now;
}
function hasScope(scope:ScopeRecord|null, edition:TownEdition):scope is ScopeRecord {
  return Boolean(scope&&scope.state===edition.state&&scope.townKey===edition.townKey&&
    typeof scope.townName==='string'&&scope.townName.trim()&&scope.townName.length<=120);
}
function makeNonce(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');}

export class CampaignCollectorContract {
  constructor(private options:RuntimeOptions) {}
  private now(){return this.options.now?.()??Date.now();}
  private async permit(day:string,kind:'issue'|'record',units:number){
    if(this.options.enabled!==true)return false;
    try {return await this.options.admission.reserve(day,kind,units)===true;}catch{return false;}
  }
  private async sign(data:TicketData){
    const body=b64(text.encode(JSON.stringify(data)));
    const mac=await crypto.subtle.sign('HMAC',this.options.key,text.encode(body));
    return body+'.'+b64(new Uint8Array(mac));
  }
  private async verify(ticket:unknown,origin:string,now:number):Promise<TicketData|null>{
    if(typeof ticket!=='string'||ticket.length>768||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(ticket))return null;
    try{
      const [body,mac]=ticket.split('.');
      if(!await crypto.subtle.verify('HMAC',this.options.key,unb64(mac),text.encode(body)))return null;
      const d=JSON.parse(decoder.decode(unb64(body))) as TicketData;
      if(!strictKeys(d,['state','townKey','promotionId','nonce','issuedAt','expiresAt','origin'])||
        !validCampaignId(d.promotionId)||typeof d.nonce!=='string'||!/^[0-9a-f]{32}$/.test(d.nonce)||
        d.origin!==origin||!canonicalCampaignEdition('/directory/'+String(d.state).toLowerCase()+'/'+d.townKey)||
        typeof d.issuedAt!=='number'||typeof d.expiresAt!=='number'||!Number.isSafeInteger(d.issuedAt)||!Number.isSafeInteger(d.expiresAt)||
        d.issuedAt>now||d.expiresAt<=now||d.expiresAt-d.issuedAt>CAMPAIGN_COLLECTOR_LIMITS.maxTicketMs||
        dayOf(d.issuedAt)!==dayOf(now))return null;
      return d;
    }catch{return null;}
  }
  // A ticket is only minted for a canonical published edition and a current
  // official native Daily Deal row, never for a random requested campaign.
  async issue(origin:RequestOrigin,input:unknown):Promise<{promotionId:string;ticket:string}[]>{
    if(!this.options.enabled||!isSameOrigin(origin)||!strictKeys(input,['path','promotionIds']))return [];
    const request=input as {path:unknown;promotionIds:unknown};
    const edition=canonicalCampaignEdition(request.path);
    if(!edition||!Array.isArray(request.promotionIds)||request.promotionIds.length<1||
      request.promotionIds.length>CAMPAIGN_COLLECTOR_LIMITS.batch||!request.promotionIds.every(validCampaignId)||
      new Set(request.promotionIds).size!==request.promotionIds.length)return [];
    const now=this.now(),day=dayOf(now);
    if(!await this.permit(day,'issue',request.promotionIds.length))return [];
    try{
      const scope=await this.options.registry.town(edition);
      if(!hasScope(scope,edition))return [];
      const rows=await this.options.registry.placements(request.promotionIds,edition);
      const valid=rows.filter(row=>request.promotionIds instanceof Array && request.promotionIds.includes(row.id)&&active(row,scope,now));
      const byId=new Map(valid.map(row=>[row.id,row]));
      return Promise.all([...byId.values()].map(async row=>({
        promotionId:row.id,
        ticket:await this.sign({...edition,promotionId:row.id,nonce:makeNonce(),origin:origin.hostOrigin,issuedAt:now,
          expiresAt:Math.min(Date.parse(row.ends_at),now+CAMPAIGN_COLLECTOR_LIMITS.maxTicketMs,nextMidnight(now))}),
      })));
    }catch{return [];}
  }
  // Caller may supply only ticket + signal. All campaign/market/count/time data
  // is derived from server-signed evidence; replay is stopped by durable storage.
  async record(origin:RequestOrigin,input:unknown):Promise<number>{
    if(!this.options.enabled||!isSameOrigin(origin)||!strictKeys(input,['events']))return 0;
    const events=(input as {events:unknown}).events;
    if(!Array.isArray(events)||events.length<1||events.length>CAMPAIGN_COLLECTOR_LIMITS.batch||
      !events.every(e=>strictKeys(e,['ticket','event'])&&typeof e.ticket==='string'&&e.ticket.length<=768&&
        (e.event==='impression'||e.event==='click')))return 0;
    const now=this.now(),day=dayOf(now);
    if(!await this.permit(day,'record',events.length))return 0;
    const candidates=await Promise.all(events.map(async event=>({event:event.event as CampaignSignal,data:await this.verify(event.ticket,origin.hostOrigin,now)})));
    const valid=candidates.filter((event):event is {event:CampaignSignal;data:TicketData}=>event.data!==null);
    if(!valid.length)return 0;
    const edition:TownEdition={state:valid[0].data.state,townKey:valid[0].data.townKey};
    // One town edition per batch, to retain a single bounded source lookup.
    if(valid.some(({data})=>data.state!==edition.state||data.townKey!==edition.townKey))return 0;
    try{
      const scope=await this.options.registry.town(edition);
      if(!hasScope(scope,edition))return 0;
      const ids=[...new Set(valid.map(({data})=>data.promotionId))];
      const published=await this.options.registry.placements(ids,edition);
      const live=new Set(published.filter(row=>ids.includes(row.id)&&active(row,scope,now)).map(row=>row.id));
      const unique=new Map<string,AcceptedCampaignEvent>();
      for(const {data,event} of valid){
        if(!live.has(data.promotionId))continue;
        // An impression requires >= 1s after issuance, but the browser still
        // must qualify real foreground exposure. This is not proof of humanity.
        if(event==='impression'&&now-data.issuedAt<1000)continue;
        unique.set(data.nonce+':'+event,{...edition,promotionId:data.promotionId,nonce:data.nonce,event,day,expiresAt:data.expiresAt});
      }
      if(!unique.size)return 0;
      return await this.options.store.consumeBatch([...unique.values()],CAMPAIGN_COLLECTOR_LIMITS.acceptedPerUtcDay);
    }catch{return 0;}
  }
}

type CountRow = {day:string; promotion_id:string; state:string; town_key:string; impressions:number; clicks:number};
type DaySeal = {day:string; complete:boolean; admissionExhausted:boolean; failedSourceOrStorage:boolean; revision:number};
export type CampaignSnapshot = {p_promotion_id:string;p_observed_on:string;p_edition_state:string;p_edition_town_key:string;p_impressions:number;p_clicks:number;p_revision:number};
// Pure handoff to the owner report's private service-role import contract.
// Caller is the trusted job sealing a completed UTC day. A missing/partial day
// stays unavailable; it is never padded with guessed zero snapshots.
export function prepareCampaignSnapshots(seal:DaySeal,rows:readonly CountRow[],now:number):CampaignSnapshot[]|null {
  if(seal.complete!==true||seal.admissionExhausted!==false||seal.failedSourceOrStorage!==false||
    !/^\d{4}-\d{2}-\d{2}$/.test(seal.day)||!Number.isSafeInteger(seal.revision)||seal.revision<1||
    !Number.isSafeInteger(now)||rows.length>CAMPAIGN_COLLECTOR_LIMITS.acceptedPerUtcDay)return null;
  const dayMs=Date.parse(seal.day+'T00:00:00Z');
  if(!Number.isFinite(dayMs)||dayOf(dayMs)!==seal.day||dayMs>=Math.floor(now/86400000)*86400000||dayMs<Math.floor(now/86400000)*86400000-90*86400000)return null;
  let total=0;const seen=new Set<string>(),snapshots:CampaignSnapshot[]=[];
  for(const row of rows){
    if(!strictKeys(row,['day','promotion_id','state','town_key','impressions','clicks'])||
      row.day!==seal.day||!validCampaignId(row.promotion_id)||
      canonicalCampaignEdition('/directory/'+String(row.state).toLowerCase()+'/'+row.town_key)?.state!==row.state||
      canonicalCampaignEdition('/directory/'+String(row.state).toLowerCase()+'/'+row.town_key)?.townKey!==row.town_key||
      !Number.isSafeInteger(row.impressions)||row.impressions<0||!Number.isSafeInteger(row.clicks)||row.clicks<0||
      row.impressions+row.clicks===0)return null;
    const key=[row.promotion_id,row.state,row.town_key].join(':');
    if(seen.has(key))return null;seen.add(key);
    total+=row.impressions+row.clicks;
    if(total>CAMPAIGN_COLLECTOR_LIMITS.acceptedPerUtcDay)return null;
    snapshots.push({p_promotion_id:row.promotion_id,p_observed_on:row.day,p_edition_state:row.state,p_edition_town_key:row.town_key,
      p_impressions:row.impressions,p_clicks:row.clicks,p_revision:seal.revision});
  }
  return snapshots;
}
