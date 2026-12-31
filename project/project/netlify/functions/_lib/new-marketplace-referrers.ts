/** New V3 order attribution only. No client referral, checkout-click, founding
 * enrollment or mutable profile fallback. Legacy captured/saved contracts are
 * not re-evaluated by this function. An unavailable DB aborts the new quote. */
type Profile = {id:string; user_id:string};
type Assignment = {influencer_profile_id:string;created_at:string};
type Source = {data:any;error?:{message?:string}|null};
const clean=(value:unknown)=>typeof value==='string'?value.trim():'';
const rows=(result:Source,label:string)=>{
  if(result.error||!Array.isArray(result.data))throw new Error('Unable to verify '+label);
  return result.data;
};
async function canonicalProfile(db:any,id:string|null):Promise<Profile|null>{
  if(!id)return null;
  const exact=await db.from('profiles').select('id,user_id').eq('id',id).limit(2);
  const match=rows(exact,'referral identity');
  if(match.length!==1||match[0].id!==id||!clean(match[0].user_id))return null;
  const owner=clean(match[0].user_id);
  const canonical=rows(await db.from('profiles').select('id,user_id').eq('user_id',owner).limit(2),'canonical referral owner');
  return canonical.length===1&&canonical[0].id===id&&canonical[0].user_id===owner?{id,user_id:owner}:null;
}
async function activePartner(db:any,id:string,forbiddenOwners:Set<string>):Promise<string|null>{
  const p=await canonicalProfile(db,id);
  if(!p||forbiddenOwners.has(p.user_id))return null;
  const grants=rows(await db.from('user_roles').select('user_id,role,is_active')
    .eq('user_id',p.user_id).in('role',['buyer','influencer']).eq('is_active',true).limit(2),'referral partner role');
  if(!grants.some(r=>r.user_id===p.user_id&&r.is_active===true&&['buyer','influencer'].includes(r.role)))return null;
  return p.id;
}
async function explicitPartner(db:any,actor:Profile,role:'buyer'|'seller',asOf:string,forbiddenOwners:Set<string>):Promise<string|null>{
  const ids=[...new Set([actor.id,actor.user_id])];
  const prior=rows(await db.from('influencer_referrals').select('influencer_profile_id,created_at')
    .in('recruited_profile_id',ids).eq('recruited_role',role).lte('created_at',asOf).limit(2),'recorded referral assignment') as Assignment[];
  // Duplicate/ambiguous assignments are never resolved by choosing a winner.
  if(prior.length>1)return null;
  const assignment=prior[0];
  if(assignment&&(!clean(assignment.influencer_profile_id)||!Number.isFinite(Date.parse(assignment.created_at))||Date.parse(assignment.created_at)>Date.parse(asOf)))return null;
  const permanent=await db.rpc('resolve_lifetime_affiliate_referrer',{owner:actor.id,as_of:asOf});
  if(permanent.error)throw new Error('Unable to verify permanent referral attribution');
  const lifetime=clean(permanent.data);
  if(permanent.data!==null&&permanent.data!==undefined&&!lifetime)return null;
  const legacy=clean(assignment?.influencer_profile_id);
  // Two independent durable sources must agree when both exist. A missing
  // timestamped assignment cannot be invented from a mutable profile field.
  if(lifetime&&legacy&&lifetime!==legacy)return null;
  const candidate=lifetime||legacy;
  return candidate?activePartner(db,candidate,forbiddenOwners):null;
}
export async function resolveNewMarketplaceReferrers(db:any,input:{buyerId:string|null;sellerId:string|null;asOf:string}){
  if(!Number.isFinite(Date.parse(input.asOf)))throw new Error('Invalid referral snapshot time');
  const [buyer,seller]=await Promise.all([canonicalProfile(db,input.buyerId),canonicalProfile(db,input.sellerId)]);
  const none={buyerReferrerId:null,sellerReferrerId:null};
  if(!buyer||!seller||buyer.user_id===seller.user_id)return none;
  const forbiddenOwners=new Set([buyer.user_id,seller.user_id]);
  const [buyerReferrerId,sellerReferrerId]=await Promise.all([
    explicitPartner(db,buyer,'buyer',input.asOf,forbiddenOwners),
    explicitPartner(db,seller,'seller',input.asOf,forbiddenOwners),
  ]);
  // The same independent partner may have genuinely referred BOTH parties:
  // the historical two distinct V3 slots remain unchanged (one frozen ID each).
  return {buyerReferrerId,sellerReferrerId};
}
