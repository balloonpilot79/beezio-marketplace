import {useEffect,useState} from 'react';
import {verifiedRedemption,reportedRedemption} from '../../shared/verifiedRedemption';
import {copyTextToClipboard} from '../utils/clipboard';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
export default function CopyOfferCode({id,url,showMerchantLink=true}:{id:string;url:string;showMerchantLink?:boolean}){
 const [now,setNow]=useState(Date.now);const [message,setMessage]=useState('');
 useEffect(()=>{if(typeof window==='undefined')return;const timer=window.setInterval(()=>setNow(Date.now()),30_000);return ()=>window.clearInterval(timer)},[]);
 const verified=verifiedRedemption(id,url,now), reported=reportedRedemption(id,url,now);if(!verified&&!reported)return null; const offer=verified||reported!; const codes=verified?[verified.code]:reported!.codes;
 return <div className="bz-promo-panel my-2 rounded-lg border border-amber-300 bg-amber-50 p-2" aria-label={reported?"Reported online promo codes":"Verified promo code"}>
 <span className="bz-promo-title block text-sm font-semibold">{reported?"Try these codes · confirm in cart":"Use code"}</span>
 <div className="bz-promo-codes">{codes.map(code=><span key={code} className="bz-promo-code-row"><code>{code}</code><button type="button" aria-label={'Copy code '+code} className="min-h-11 rounded border border-amber-400 bg-white px-3 text-sm font-bold" onClick={async()=>{const copied=await copyTextToClipboard(code);setMessage(copied?'Code copied. Paste at merchant checkout.':'Select and copy the code above.');if(copied)trackVisitorAction('coupon_code_copied',{action_kind:'copy',item_kind:'deal'});}}>Copy code</button></span>)}</div> {showMerchantLink&&<a href={offer.orderUrl} target="_blank" rel="noopener noreferrer" className="bz-text-link ml-2">Order / book with merchant ↗</a>}
 <small className="bz-promo-detail block text-slate-700">{offer.detail}</small>{message&&<p role="status" className="text-sm">{message}</p>}</div>;
}
