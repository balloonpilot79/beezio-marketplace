/** Durable proposal review only, never creates/payable commission.
 * Call only after existing provider-verified ad ledger writes/reads. */
export async function recordMarkedAdReferralReview(db:{rpc:(fn:any,args:any)=>any},checkout:{
 id:string;paypal_env:string;ad_referral_snapshot_v1?:boolean
},type:'capture'|'refund'|'reversal',providerId:string,grossCents:number){
 if(checkout.ad_referral_snapshot_v1!==true)return;
 if(!/^[a-f0-9-]{36}$/i.test(checkout.id)||!['live','sandbox'].includes(checkout.paypal_env)||
   !/^[A-Z0-9-]{3,80}$/i.test(providerId)||!Number.isSafeInteger(grossCents)||grossCents<=0)throw new Error('Marked advertising referral review event is invalid.');
 const {data,error}=await db.rpc('record_ad_referral_review_event',{
  p_checkout:checkout.id,p_env:checkout.paypal_env,p_type:type,p_provider_id:providerId,p_expected_gross:grossCents,
 });
 if(error||data?.review_only!==true||data.payable_cents!==0)
  throw new Error('Advertising referral review requires reconciliation; no new charge or payable reward was authorized.');
}
