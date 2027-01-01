import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {describe,expect,it} from 'vitest';
import { CampaignCollectorContract, campaignTicketKey, CAMPAIGN_COLLECTOR_LIMITS, prepareCampaignSnapshots, type AcceptedCampaignEvent, type PublishedPlacement } from './campaign-collector-contract';
import { CampaignPageObservation } from '../shared/campaignObservation';
const placement='00000000-0000-4000-8000-000000000101';
const foreign='00000000-0000-4000-8000-000000000102';
const origin={origin:'https://beezio.co',hostOrigin:'https://beezio.co',secFetchSite:'same-origin'};
const date='2026-12-31';
const base=Date.parse(date+'T13:00:00Z');
const manifest=JSON.parse(readFileSync('public/site-index-bootstrap.json','utf8')) as {towns:[string,string,string][]};
async function fixture(enabled=true,allow=true){
 let now=base;let calls=0;let admitted=0;
 const rows:PublishedPlacement[]=[{id:placement,placement:'daily_deal',city:'Ottumwa',state:'IA',starts_at:date+'T00:00:00Z',ends_at:date+'T23:59:59Z',cancelled:false},
 {id:foreign,placement:'daily_deal',city:'Orlando',state:'FL',starts_at:date+'T00:00:00Z',ends_at:date+'T23:59:59Z',cancelled:false}];
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync('docs/sql/campaign-collector-edge-prototype.sql','utf8'));
 const put=db.prepare('insert into campaign_delivery_receipts(nonce,event,day,promotion_id,state,town_key,expires_at) values(?,?,?,?,?,?,?) on conflict(nonce,event) do nothing');
 const key=await campaignTicketKey(crypto.getRandomValues(new Uint8Array(32)));
 const collector=new CampaignCollectorContract({
  enabled,key,now:()=>now,
  admission:{reserve:async(_,__,units)=>{admitted+=units;return allow&&admitted<=CAMPAIGN_COLLECTOR_LIMITS.maxRequestsPerUtcDay;}},
  registry:{
   town:async edition=>{calls++;const town=manifest.towns.find(([state,slug])=>state===edition.state&&slug===edition.townKey);
     return town?{...edition,townName:town[2]}:null;},
   placements:async ids=>{calls++;return rows.filter(row=>ids.includes(row.id));},
  },
  store:{consumeBatch:async(events:readonly AcceptedCampaignEvent[],max)=>{if(max!==2000)throw Error('unexpected limit');
    db.exec('begin');try{let accepted=0;for(const e of events)accepted+=Number(put.run(e.nonce,e.event,e.day,e.promotionId,e.state,e.townKey,e.expiresAt).changes);
      db.exec('commit');return accepted;}catch(error){db.exec('rollback');throw error;}}},
 });
 return { rows,db,collector,now:()=>now,advance:(ms:number)=>{now+=ms;},calls:()=>calls,
  counts:()=>db.prepare('select promotion_id,state,town_key,impressions,clicks from campaign_edition_counts').all(),
  issue:()=>collector.issue(origin,{path:'/directory/ia/ottumwa',promotionIds:[placement]}) };
}
describe('staged trusted campaign collection contract',()=>{
 it('gate off, failed admission, malformed and cross-site requests never reach campaign data',async()=>{
  for(const f of [await fixture(false),await fixture(true,false)]){expect(await f.issue()).toEqual([]);expect(f.calls()).toBe(0);f.db.close();}
  const f=await fixture();
  try{
   expect(await f.collector.issue({...origin,origin:'https://unknown.test'},{path:'/directory/ia/ottumwa',promotionIds:[placement]})).toEqual([]);
   expect(await f.collector.issue(origin,{path:'/directory/ia/ottumwa',promotionIds:[placement],email:'bad@example.test'})).toEqual([]);
   expect(await f.collector.record(origin,{events:[{ticket:'unknown',event:'click',promotionId:placement}]})).toBe(0);
   expect(f.calls()).toBe(0);expect(f.counts()).toEqual([]);
  }finally{f.db.close();}
 });
 it('checks actual configured native publication and canonical manifest edition',async()=>{
  const f=await fixture();
  try{
   expect(await f.collector.issue(origin,{path:'/directory/ia/not-an-indexed-town',promotionIds:[placement]})).toEqual([]);
   expect(await f.collector.issue(origin,{path:'/directory/fl/orlando',promotionIds:[placement]})).toEqual([]);
   expect((await f.collector.issue(origin,{path:'/directory/ia/ottumwa',promotionIds:[foreign,placement]})).map(x=>x.promotionId)).toEqual([placement]);
   f.rows[0].cancelled=true;expect(await f.issue()).toEqual([]);
  }finally{f.db.close();}
 });
 it('qualifying observed card events increment mutually exclusive day/edition once; replay, forgery, expiry and cancellation fail',async()=>{
  const f=await fixture();
  try{
   const [{ticket}]=await f.issue();
   expect(await f.collector.record(origin,{events:[{ticket,event:'impression'}]})).toBe(0);
   const seen=new CampaignPageObservation(),element={};
   const sample=(now:number)=>seen.sample({id:placement,element,now,ratio:.8,foreground:true,imageLoaded:true,connected:true});
   sample(f.now());f.advance(1000);
   const impression=sample(f.now()),click=seen.click(placement,'https://beezio.co/deals/'+placement,true,true);
   expect(impression).toBe('impression');expect(click).toBe('click');
   const events=[{ticket,event:impression},{ticket,event:click}];
   expect(await f.collector.record(origin,{events})).toBe(2);
   expect(await f.collector.record(origin,{events})).toBe(0);
   expect(f.counts()).toEqual([{promotion_id:placement,state:'IA',town_key:'ottumwa',impressions:1,clicks:1}]);
   const forged=(ticket[0]==='A'?'B':'A')+ticket.slice(1);
   expect(await f.collector.record(origin,{events:[{ticket:forged,event:'click'}]})).toBe(0);
   const active=(await f.issue())[0].ticket;f.rows[0].cancelled=true;
   expect(await f.collector.record(origin,{events:[{ticket:active,event:'click'}]})).toBe(0);
   f.rows[0].cancelled=false;f.advance(CAMPAIGN_COLLECTOR_LIMITS.maxTicketMs);
   expect(await f.collector.record(origin,{events:[{ticket:active,event:'click'}]})).toBe(0);
  }finally{f.db.close();}
 });
 it('atomic daily cap fails closed and does not add partial rows',async()=>{
  const f=await fixture();
  try{
   const [{ticket}]=await f.issue();f.advance(1000);
   f.db.prepare('insert into campaign_daily_budget values (?,?)').run(date,1999);
   expect(await f.collector.record(origin,{events:[{ticket,event:'impression'},{ticket,event:'click'}]})).toBe(0);
   expect(f.counts()).toEqual([]);
   expect(await f.collector.record(origin,{events:[{ticket,event:'click'}]})).toBe(1);
   expect(await f.collector.record(origin,{events:[{ticket,event:'impression'}]})).toBe(0);
   expect(f.counts()).toEqual([{promotion_id:placement,state:'IA',town_key:'ottumwa',impressions:0,clicks:1}]);
  }finally{f.db.close();}
 });
});

describe('private owner-report snapshot export',()=>{
 it('exports only actual nonduplicated finalized days, never partial/unknown or synthetic zeros',()=>{
  const tomorrow=Date.parse('2027-01-01T01:00:00Z');
  const seal={day:date,complete:true,admissionExhausted:false,failedSourceOrStorage:false,revision:2};
  const row={day:date,promotion_id:placement,state:'IA',town_key:'ottumwa',impressions:3,clicks:1};
  expect(prepareCampaignSnapshots(seal,[row],tomorrow)).toEqual([{p_promotion_id:placement,p_observed_on:date,p_edition_state:'IA',
    p_edition_town_key:'ottumwa',p_impressions:3,p_clicks:1,p_revision:2}]);
  expect(prepareCampaignSnapshots(seal,[row],base)).toBeNull();
  expect(prepareCampaignSnapshots({...seal,complete:false},[row],tomorrow)).toBeNull();
  expect(prepareCampaignSnapshots({...seal,admissionExhausted:true},[row],tomorrow)).toBeNull();
  expect(prepareCampaignSnapshots({...seal,failedSourceOrStorage:true},[row],tomorrow)).toBeNull();
  expect(prepareCampaignSnapshots(seal,[row,row],tomorrow)).toBeNull();
  expect(prepareCampaignSnapshots(seal,[{...row,town_key:'ottumwa/'}],tomorrow)).toBeNull();
  expect(prepareCampaignSnapshots(seal,[{...row,impressions:0,clicks:0}],tomorrow)).toBeNull();
  expect(prepareCampaignSnapshots(seal,[],tomorrow)).toEqual([]); // not actual zero
 });
});
