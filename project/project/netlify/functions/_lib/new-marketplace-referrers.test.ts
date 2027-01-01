import { describe, expect, it } from 'vitest';
import { resolveNewMarketplaceReferrers } from './new-marketplace-referrers';
import { allocateMarketplacePurchaseReferrals } from '../../../shared/marketplaceOrderV3';
const before='2026-12-30T00:00:00Z',asOf='2026-12-31T00:00:00Z',future='2027-01-01T00:00:00Z';
type Row=Record<string,any>;
function db(options:{assignments?:Row[];permanent?:Record<string,string|null>;profiles?:Row[];roles?:Row[];error?:string}={}){
 const profiles=options.profiles??[{id:'buyer',user_id:'buyer-user'},{id:'seller',user_id:'seller-user'},{id:'partner',user_id:'partner-user'},{id:'other',user_id:'other-user'}];
 const roles=options.roles??[{user_id:'partner-user',role:'buyer',is_active:true},{user_id:'other-user',role:'influencer',is_active:true}];
 return {
  from(table:string){
   let data=[...(table==='profiles'?profiles:table==='user_roles'?roles:options.assignments??[])];
   let limit=1000;
   const q={
    select(){return q;},eq(k:string,v:unknown){data=data.filter(r=>r[k]===v);return q;},
    in(k:string,v:unknown[]){data=data.filter(r=>v.includes(r[k]));return q;},
    lte(k:string,v:string){data=data.filter(r=>r[k]<=v);return q;},
    limit(n:number){limit=n;return q;},
    then(resolve:(v:unknown)=>unknown){return Promise.resolve(resolve({data:data.slice(0,limit),error:options.error===table?{message:'offline'}:null}));}
   };
   return q;
  },
  rpc(_n:string,args:{owner:string;as_of:string}){ expect(args.as_of).toBe(asOf);return {data:options.permanent?.[args.owner]??null,error:options.error==='rpc'?{message:'offline'}:null};}
 };
}
const assignment=(party:string,role:string,referrer:string,date=before)=>({recruited_profile_id:party,recruited_role:role,influencer_profile_id:referrer,created_at:date});
const resolve=(opts?:Parameters<typeof db>[0])=>resolveNewMarketplaceReferrers(db(opts),{buyerId:'buyer',sellerId:'seller',asOf});
const none={buyerReferrerId:null,sellerReferrerId:null};
describe('new marketplace V3 explicit referral snapshots',()=>{
 it('no assigned partner means no referral rewards; the actual fee stays with Beezio, not a buyer charge increase',async()=>{
  const r=await resolve();expect(r).toEqual(none);
  for(const fee of [0,300])expect(allocateMarketplacePurchaseReferrals({...r,platformFeeCents:fee,eligiblePaidPurchase:true})).toEqual({buyerReferrerCents:0,sellerReferrerCents:0,platformRetainedBeforeCostsCents:fee});
 });
 it('one verified shopper or merchant gets only its applicable frozen slot',async()=>{
  const a=await resolve({assignments:[assignment('buyer','buyer','partner')]});expect(a).toEqual({buyerReferrerId:'partner',sellerReferrerId:null});
  expect(allocateMarketplacePurchaseReferrals({...a,eligiblePaidPurchase:true})).toEqual({buyerReferrerCents:100,sellerReferrerCents:0,platformRetainedBeforeCostsCents:200});
  const b=await resolve({assignments:[assignment('seller','seller','other')]});expect(b).toEqual({buyerReferrerId:null,sellerReferrerId:'other'});
  expect(allocateMarketplacePurchaseReferrals({...b,eligiblePaidPurchase:true})).toEqual({buyerReferrerCents:0,sellerReferrerCents:50,platformRetainedBeforeCostsCents:250});
 });
 it('both independent parties, same genuine partner allowed for both distinct qualifying slots',async()=>{
  for(const seller of ['partner','other']){
   const r=await resolve({assignments:[assignment('buyer','buyer','partner'),assignment('seller','seller',seller)]});
   expect(r).toEqual({buyerReferrerId:'partner',sellerReferrerId:seller});
   expect(allocateMarketplacePurchaseReferrals({...r,eligiblePaidPurchase:true})).toEqual({buyerReferrerCents:100,sellerReferrerCents:50,platformRetainedBeforeCostsCents:150});
   expect(allocateMarketplacePurchaseReferrals({...r,eligiblePaidPurchase:false})).toEqual({buyerReferrerCents:0,sellerReferrerCents:0,platformRetainedBeforeCostsCents:0});
  }
 });
 it('rejects self/counterparty and same-auth aliases; no automatic seller fallback',async()=>{
  expect(await resolve({assignments:[assignment('buyer','buyer','buyer'),assignment('seller','seller','buyer')]})).toEqual(none);
  expect(await resolve({permanent:{buyer:'seller',seller:'seller'}})).toEqual(none);
  expect(await resolve({profiles:[{id:'buyer',user_id:'buyer-user'},{id:'seller',user_id:'seller-user'},{id:'alias',user_id:'buyer-user'}],assignments:[assignment('buyer','buyer','alias')]})).toEqual(none);
 });
 it('future, duplicate, conflicting, inactive and absent identities earn no new referral',async()=>{
  expect(await resolve({assignments:[assignment('buyer','buyer','partner',future)]})).toEqual(none);
  expect(await resolve({assignments:[assignment('buyer','buyer','partner'),assignment('buyer','buyer','partner')]})).toEqual(none);
  expect(await resolve({assignments:[assignment('seller','seller','partner')],permanent:{seller:'other'}})).toEqual(none);
  expect(await resolve({assignments:[assignment('buyer','buyer','partner')],roles:[]})).toEqual(none);
  expect(await resolve({permanent:{buyer:'missing'}})).toEqual(none);
 });
 it('accepts an exact verified immutable lifetime assignment; distinct sources must agree',async()=>{
  expect(await resolve({permanent:{seller:'partner'}})).toEqual({buyerReferrerId:null,sellerReferrerId:'partner'});
  expect(await resolve({assignments:[assignment('buyer','buyer','partner')],permanent:{buyer:'partner'}})).toEqual({buyerReferrerId:'partner',sellerReferrerId:null});
 });
 it('fails closed on lookup outage rather than manufacturing a zero or partner',async()=>{
  for(const error of ['profiles','influencer_referrals','rpc','user_roles'])await expect(resolve({error,permanent:{buyer:'partner'}})).rejects.toThrow('Unable to verify');
 });
});
