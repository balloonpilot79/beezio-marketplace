import {describe,it,expect} from 'vitest';
import localFeed from '../public/data/local-specials.json' with {type:'json'};
import metro from './menuMetroCoverage.json' with {type:'json'};
import evidence from './nationalSavingsFreshness.json' with {type:'json'};
import presence from './couponChainPresence.json' with {type:'json'};
import {corporateCouponFeed,isCorporateCouponMerchant} from './corporateCouponPolicy';
import {currentTownSpecials,regionalAttractionSpecials,nationalTravelSpecials} from '../src/utils/townSpecials';
import {currentTownMenuValues,menuCampaignRegistry,menuValues} from './townMenuValue';
import {currentSavings,savingsCatalog,townSavings,savingsMerchantKey,directoryBrandEvidence} from './savingsCatalog';

const now=Date.now(), day=86400_000;
const ms=(date?: string|null)=>Date.parse(date||'');
const key=(state:string,city:string)=>state.toLowerCase()+'/'+city.toLowerCase().normalize('NFKD').replace(/\p{M}|['’]/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const cityEquals=(a:string,b:string)=>a.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()===b.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const rows=(corporateCouponFeed(localFeed) as typeof localFeed).offers as Array<(typeof localFeed.offers)[number] & {enabled?:boolean;travelOnly?:boolean;statewideTravel?:boolean;nationalTravel?:boolean;regionalTownKeys?:string[];regionalStates?:string[];audience?:string}>;
const active=(r:typeof rows[number],time:number)=>r.enabled!==false && ms(r.startsAt)<=time && ms(r.verifiedAt)<=time && time<Math.min(ms(r.endsAt),ms(r.verifiedAt)+14*day);
const ids=(r:ReadonlyArray<{id:string}>)=>r.map(x=>x.id).sort();
const areaFromKey=(k:string)=>({state:k.split('/')[0].toUpperCase(),city:k.split('/')[1].replace(/-/g,' ')});

describe('refreshed release invariants (no historical counts or timestamps)',()=>{
 it('only exposes matching, current corporate local offers, and preserves exact destination dates',()=>{
  expect(localFeed.version).toBe(1); expect(localFeed.offers.length).toBeGreaterThan(0);
  expect(new Set(localFeed.offers.map(r=>r.id)).size).toBe(localFeed.offers.length);
  for(const row of rows){
   expect(isCorporateCouponMerchant(row.merchant)).toBe(true);
   expect(new URL(row.sourceUrl).protocol).toBe('https:');
   const area={city:row.city,state:row.state};
   const own=currentTownSpecials({version:1,offers:[row]},area,now);
   expect(ids(own)).toEqual(active(row,now)&&row.travelOnly!==true?[row.id]:[]);
   if(own[0])expect(own[0].ends).toBe(Math.min(ms(row.endsAt),ms(row.verifiedAt)+14*day));
   expect(currentTownSpecials({version:1,offers:[row]}, {city:'Unrelated QA city',state:row.state},now)).toEqual([]);
   expect(currentTownSpecials({version:1,offers:[row]}, {city:row.city,state:row.state==='IA'?'FL':'IA'},now)).toEqual([]);
   const expiry=Math.min(ms(row.endsAt),ms(row.verifiedAt)+14*day);
   expect(currentTownSpecials({version:1,offers:[row]},area,expiry)).toEqual([]);
   expect(currentTownSpecials({version:1,offers:[{...row,enabled:false}]},area,now)).toEqual([]);
  }
  for(const area of new Map(rows.map(r=>[key(r.state,r.city),{state:r.state,city:r.city}])).values()){
   const expected=rows.filter(r=>active(r,now)&&r.travelOnly!==true&&r.state===area.state&&cityEquals(r.city,area.city));
   expect(ids(currentTownSpecials({version:1,offers:rows},area,now))).toEqual(ids(expected));
  }
 });
 it('respects independently stated regional keys, statewide coverage, and resident restrictions',()=>{
  const areas=new Map<string,{state:string;city:string}>();
  for(const r of rows){
   areas.set(key(r.state,r.city),{state:r.state,city:r.city});
   for(const k of r.regionalTownKeys||[])areas.set(k,areaFromKey(k));
   for(const state of r.regionalStates||[])areas.set(state+'/qa-remote-city',{state,city:'QA remote city'});
  }
  for(const area of areas.values()){
   const expected=rows.filter(r=>active(r,now)&&r.category==='attraction'&&!(r.state===area.state&&cityEquals(r.city,area.city))&&
    (r.regionalStates||[]).includes(area.state)&&(r.audience!=='resident-only'||r.state===area.state)&&
    ((r.statewideTravel===true&&r.state===area.state)||(r.regionalTownKeys||[]).includes(key(area.state,area.city))));
   const actual=regionalAttractionSpecials({version:1,offers:rows},area,now);
   expect(ids(actual)).toEqual(ids(expected));
   for(const deal of actual){const source=rows.find(r=>r.id===deal.id)!;expect(deal.destination).toEqual({city:source.city,state:source.state});}
  }
  const travel=nationalTravelSpecials({version:1,offers:rows},now);
  expect(ids(travel)).toEqual(ids(rows.filter(r=>active(r,now)&&['attraction','lodging'].includes(r.category||'')&&r.nationalTravel===true&&r.audience!=='resident-only')));
  for(const deal of travel){const source=rows.find(r=>r.id===deal.id)!;expect(deal.destination).toEqual({city:source.city,state:source.state});}
 });
 it('exposes only active enabled menu branches; nearby destinations stay same-state and within radius',()=>{
  const origins=metro.origins as Record<string,Record<string,number>>;
  const candidates=new Map<string,{state:string;city:string}>();
  for(const c of menuCampaignRegistry.campaigns)for(const l of c.locations)candidates.set(key(l.state,l.city),{state:l.state,city:l.city});
  for(const targets of Object.values(origins))for(const k of Object.keys(targets))if(!candidates.has(k))candidates.set(k,areaFromKey(k));
  candidates.set('ia/qa-remote-city',{city:'QA remote city',state:'IA'});
  for(const menu of menuValues){
   const campaign=menuCampaignRegistry.campaigns.find(c=>c.merchant===menu.merchant)!;
   expect(campaign.enabled).toBe(true);
   const branch=campaign.locations.find(l=>l.city===menu.city&&l.state===menu.state&&l.url===menu.url);
   expect(branch?.enabled).toBe(true);
   expect(menu.reviewBy).toBe(branch?.reviewBy); expect(menu.checkedAt).toBe(branch?.checkedAt);
   expect(new URL(menu.url).protocol).toBe('https:');
  }
  for(const [target,area] of candidates){
   const live=menuValues.filter(x=>x.state===area.state&&ms(x.checkedAt)<=now&&now<Math.min(ms(x.reviewBy),ms(x.checkedAt)+14*day));
   const blocked=new Set(menuCampaignRegistry.campaigns.filter(c=>c.locations.some(l=>key(l.state,l.city)===target&&l.enabled!==true)).map(c=>c.merchant));
   const exact=live.filter(x=>key(x.state,x.city)===target);
   const expected=new Map(exact.map(x=>[x.merchant+'|'+x.title,x]));
   const nearby=live.map(x=>({x,d:origins[key(x.state,x.city)]?.[target]})).filter(({x,d})=>typeof d==='number'&&d<=metro.radiusMiles&&!blocked.has(x.merchant)).sort((a,b)=>a.d-b.d||a.x.id.localeCompare(b.x.id));
   for(const {x} of nearby){const k=x.merchant+'|'+x.title;if(!expected.has(k))expected.set(k,x);}
   const result=currentTownMenuValues(area,now);
   expect(ids(result)).toEqual(ids([...expected.values()]));
   for(const item of result){
    expect(item.state).toBe(area.state);
    if(key(item.state,item.city)!==target){expect(item.nearbyMiles).toBe(origins[key(item.state,item.city)][target]);expect(item.terms).toContain(item.city);}
   }
  }
  const expired=Math.max(now,...menuValues.map(x=>Math.min(ms(x.reviewBy),ms(x.checkedAt)+14*day)));
  for(const area of candidates.values())expect(currentTownMenuValues(area,expired)).toEqual([]);
 });
 it('honors only exact fresh national facts and never presents reported codes as national fallback',()=>{
  const proofs=evidence.offers as Record<string,{url:string;title:string;terms:string;expires?:string|null;verifiedAt:string}>;
  const verification=(entry:typeof savingsCatalog[number],time:number)=>{
   const p=proofs[entry.id], base=ms(entry.checked+'T00:00:00Z');
   const v=(p&&p.url===entry.url&&p.title===entry.title&&p.terms===entry.terms&&(p.expires||undefined)===entry.expires&&['offer','program','official-code'].includes(entry.kind))?ms(p.verifiedAt):NaN;
   return Number.isFinite(v)&&v>=base&&v<=time?v:base;
  };
  const states=[...new Set(['IA','FL','IL','TN','AK',...savingsCatalog.flatMap(x=>x.states||[])])];
  for(const time of [now,now+15*day]){
   for(const state of states){
    const expected=savingsCatalog.filter(e=>{const base=ms(e.checked+'T00:00:00Z'),checked=verification(e,time);
      return time>=ms(e.startsAt||e.checked+'T00:00:00Z')&&(e.kind==='finder'||time<checked+14*day)&&(!e.expires||time<ms(e.expires))&&
      ((!e.reviewBy&&checked===base)||time<(checked>base?checked+14*day:ms(e.reviewBy)))&&(!e.states||e.states.includes(state));});
    const current=currentSavings(state,time);expect(ids(current)).toEqual(ids(expected));
    const available=new Set(current.map(x=>x.id));
    const unknown=townSavings(state,0,time,'QA remote city',[]);
    for(const card of unknown){expect(available.has(card.id)).toBe(true);if(card.kind!=='finder'){expect(card.placementScope).toBe('national-check');expect(['offer','program','official-code']).toContain(card.kind);expect(card.terms).toContain('not verified');}}
    expect(townSavings(state,1,time,'QA remote city',[]).every(x=>x.kind==='finder')).toBe(true);
   }
  }
  for(const k of Object.keys(presence.towns)){
   const area=areaFromKey(k),brands=directoryBrandEvidence(area.state,area.city,now),available=new Set(currentSavings(area.state,now).map(x=>x.id));
   for(const card of townSavings(area.state,0,now,area.city)){
    expect(available.has(card.id)).toBe(true);
    if(card.kind==='reported-code'||card.kind==='reported-offer'){
     expect(card.placementScope).toBe('directory-match');
     if(k!=='ia/ottumwa')expect(brands).toContain(card.brandKey||savingsMerchantKey(card.merchant));
    }
   }
  }
 });
});
