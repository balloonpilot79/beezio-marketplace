import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../contexts/AuthContextMultiRole';
import {advertiserInquiryRequest,type InquiryPage} from '../utils/advertisingInquiryClient';
import {inquiryArea,inquiryBudgetLabels,inquiryStatusLabels,inquiryStatuses,packageLabel,cadenceLabel,type InquiryRecord,type InquiryStatus} from '../../shared/advertisingInquiry';

export default function AdminAdvertisingInquiries(){
  const {user}=useAuth();
  return user?<AdminInquiryQueue key={user.id}/>:null;
}
function AdminInquiryQueue(){
  const [filter,setFilter]=useState<InquiryStatus>('submitted'),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[data,setData]=useState<InquiryPage>();
  const [error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const request=new AbortController();setData(undefined);setError('');
    advertiserInquiryRequest<InquiryPage>('review',{page:String(page),status:filter},undefined,request.signal)
      .then(result=>{if(!request.signal.aborted)setData(result);}).catch(reason=>{if(!request.signal.aborted)setError(reason.message);});
    return()=>request.abort();
  },[filter,page,revision]);
  async function update(row:InquiryRecord,next:InquiryStatus){
    if(busy)return;setBusy(true);setError('');setStatus('');
    try{
      await advertiserInquiryRequest('status',{}, {id:row.id,expected_status:row.status,status:next});
      setStatus('Inquiry status updated. No email, booking, ad publication, or charge was made.');setPage(0);setRevision(x=>x+1);
    }catch(reason){setError((reason as Error).message);}finally{setBusy(false);}
  }
  return <main className="mx-auto max-w-4xl space-y-4 bg-white p-4 text-slate-900 sm:p-6">
    <Link className="bz-text-link" to="/admin/platform">Back to platform dashboard</Link>
    <h1 className="text-3xl font-bold">Advertising inquiry queue</h1>
    <p>Private requests for optional advertising. Review business identity, reach and budget before any future commitment. Status updates do not email the requester, publish ads, or activate payments.</p>
    <label className="block">Status <select className="rounded border p-2" value={filter} onChange={event=>{setPage(0);setFilter(event.target.value as InquiryStatus);}}>
      {inquiryStatuses.map(s=><option key={s} value={s}>{inquiryStatusLabels[s]}</option>)}
    </select></label>
    {error&&<p role="alert" className="text-red-700">{error} <button className="underline" onClick={()=>setRevision(x=>x+1)}>Reload queue</button></p>}
    {status&&<p role="status">{status}</p>}
    {!data&&!error?<p role="status">Loading inquiries…</p>:data?.inquiries.length===0?<p>No requests in this queue.</p>:data?.inquiries.map(row=><article className="space-y-2 rounded-xl border p-4 break-words" key={row.id}>
      <h2 className="font-semibold text-lg">{row.business_name}</h2>
      <p>{inquiryArea(row)} · {row.starts_on} – {row.ends_on}</p><p>{packageLabel(row.package_key)} · {cadenceLabel(row.repeat_interest)}</p><p>Estimated budget: {inquiryBudgetLabels[row.budget]} (not a contracted price).</p>
      <p>Verified account email: {row.contact_email}</p>{row.website&&<p>Business website (as supplied): {row.website}</p>}
      {row.notes&&<p>{row.notes}</p>}
      <p>Received: {new Date(row.created_at).toLocaleString()} · {inquiryStatusLabels[row.status]}</p>
      <div className="flex flex-wrap gap-3">{row.status==='submitted'&&<button className="bz-button bz-button-gold" disabled={busy} onClick={()=>void update(row,'reviewing')}>Mark under review</button>}{row.status!=='closed'&&<button className="bz-button bz-button-outline" disabled={busy} onClick={()=>void update(row,'closed')}>Close inquiry (no ad)</button>}</div>
    </article>)}
    <div className="flex gap-3">{page>0&&<button className="bz-button bz-button-outline" onClick={()=>setPage(x=>x-1)}>Previous</button>}{data?.more&&<button className="bz-button bz-button-outline" onClick={()=>setPage(x=>x+1)}>Next</button>}</div>
  </main>;
}
