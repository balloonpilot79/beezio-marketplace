import {supabase} from '../lib/supabase';
export async function localGiveawayRequest<T>(query:Record<string,string>={},body?:Record<string,unknown>,auth=false,signal?:AbortSignal):Promise<T>{
 const token=auth?(await supabase.auth.getSession()).data.session?.access_token:undefined;
 if(auth&&!token)throw Error('Sign in to continue.');
 const r=await fetch('/.netlify/functions/local-business-giveaway?'+new URLSearchParams(query),{
  method:body?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined,signal,
 });
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data)throw Error(data?.error||'Could not load the local giveaway.');
 return data;
}
