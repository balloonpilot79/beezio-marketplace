import {useState,type FormEvent} from 'react';
import {localGiveawayRequest} from '../utils/localBusinessGiveawayClient';
import {localGiveawayPath,type LocalCampaign} from '../../shared/localBusinessGiveaway';
type Review={campaign:(LocalCampaign&{winner_entry_id:string|null;fulfillment_ref:string|null})|null;winnerEmail:string|null};
export default function BusinessGiveawayCampaignReview({id}:{id:string}){
 const [review,setReview]=useState<Review>(),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const errmsg=(e:unknown)=>e instanceof Error?e.message:'Could not complete the request.';
 const refresh=async(contact=false)=>{
  setReview(await localGiveawayRequest<Review>({view:'admin',id,...(contact?{contact:'1'}:{})},undefined,true));
 };
 async function load(contact=false){
  setError('');setBusy(true);
  try{await refresh(contact);}catch(e){setError(errmsg(e));}finally{setBusy(false);}
 }
 async function action(step:string,body:Record<string,unknown>={}){
  setError('');setMessage('');setBusy(true);
  try{
   const result=await localGiveawayRequest<{status:string}>({},{id,action:step,confirm:true,...body},true);
   setMessage(result.status==='approved'?'Giveaway published.':result.status==='drawn'?'Drawing recorded.':result.status==='notified'?'Notification recorded.':'Prize fulfillment recorded.');
   await refresh();
  }catch(e){setError(errmsg(e));}finally{setBusy(false);}
 }
 const verify=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();const f=new FormData(event.currentTarget);
  if(f.get('confirmed')==='on'&&window.confirm('Publish this local giveaway and lock its official rules?'))void action('approve',{rules:f.get('rules')});
 };
 const c=review?.campaign;
 return <div className="space-y-2 rounded-lg border p-3">
  {!review?<button className="bz-button" type="button" disabled={busy} onClick={()=>void load()}>Manage campaign</button>:!c?
    <form className="space-y-2" onSubmit={verify}>
     <label className="block">Final reviewed official rules<textarea name="rules" required minLength={80} maxLength={12000} rows={6} className="block w-full rounded border p-2"/></label>
     <p className="text-sm">Confirm sponsor identity, verified prize and artwork, entry and eligibility terms, deadline (Central time), random drawing, winner contact, and how the business will honor the prize.</p>
     <label className="flex gap-2"><input name="confirmed" type="checkbox" required/> I verified the sponsor, artwork and prize arrangement, and approved the final rules.</label>
     <button className="bz-button bz-button-gold" disabled={busy}>Approve and publish giveaway</button>
    </form>:
    <>
     <a className="underline" href={localGiveawayPath(id)}>Open published giveaway page</a>
     {!c.drawn_at?<p>Drawing unlocks after the approved end date.</p>:<p>Drawing recorded from {c.entry_count} eligible verified-email entries. {c.winner_entry_id?'Winner selected; verify eligibility before contacting.':'No winner: no entries.'}</p>}
     {!c.drawn_at&&<button className="bz-button" type="button" disabled={busy||Date.now()<Date.parse(c.ends_at)} onClick={()=>{if(window.confirm('Draw one entrant at random?'))void action('draw');}}>Draw one winner</button>}
     {c.winner_entry_id&&<>
      {!review.winnerEmail?<button className="bz-button" type="button" disabled={busy} onClick={()=>void load(true)}>Show winner’s verified contact</button>:<p>Private winner email: {review.winnerEmail}</p>}
      <p>{c.notified_at?'Winner notification recorded.':'Winner has not been marked notified.'} No email is sent by these controls.</p>
      {!c.notified_at&&<button className="bz-button" type="button" disabled={busy} onClick={()=>{if(window.confirm('Record only if the verified winner was actually contacted. Continue?'))void action('notice');}}>Record actual winner notification</button>}
      {c.fulfilled_at?<p>Prize fulfillment recorded.</p>:c.notified_at&&<form className="space-y-2" onSubmit={e=>{
       e.preventDefault();const f=new FormData(e.currentTarget);
       if(window.confirm('Confirm the winner received the prize?'))void action('fulfill',{reference:f.get('reference')});
      }}><label className="block">Non-secret fulfillment reference<input name="reference" minLength={3} maxLength={160} required className="block w-full rounded border p-2" placeholder="e.g. prize received at the business"/></label>
      <button className="bz-button" disabled={busy}>Record actual prize fulfillment</button></form>}
     </>}
    </>}
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 </div>;
}
