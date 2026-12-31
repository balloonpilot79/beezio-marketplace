import { supabase } from '../lib/supabase';
import type { InquiryRecord } from '../../shared/advertisingInquiry';

export const advertisingInquiryEnabled=import.meta.env.VITE_ADVERTISING_INQUIRIES_ENABLED==='true';
type Action='mine'|'review'|'submit'|'status';
export async function advertiserInquiryRequest<T>(action:Action,params:Record<string,string>={},body?:object,signal?:AbortSignal):Promise<T>{
  const {data,error}=await supabase.auth.getSession();
  if(error||!data.session?.access_token)throw Error('Sign in with your business account.');
  const response=await fetch('/.netlify/functions/business-advertising-inquiries?'+new URLSearchParams({...params,action}),{
    method:body?'POST':'GET',headers:{Authorization:'Bearer '+data.session.access_token,...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,signal,cache:'no-store',
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Error(result?.error||'Could not load advertising inquiries.');
  return result;
}
export type InquiryPage = {inquiries:InquiryRecord[];more:boolean};
