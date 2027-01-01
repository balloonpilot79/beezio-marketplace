// The free-host release may use the existing database signup triggers instead
// of the Netlify admin bootstrap. Never infer role from user-editable metadata.
import { isReadOnlyReleasePreview } from './releasePreviewHost';
export const freeHostingSignup = String(import.meta.env.VITE_FREE_HOSTING_SIGNUP || 'false') === 'true' && !isReadOnlyReleasePreview();
export const paymentsAvailable = String(import.meta.env.VITE_PAYMENTS_ENABLED || 'true') === 'true';

type VerifiedUser={id:string;email?:string;email_confirmed_at?:string};
type DB={
 auth:{getUser():Promise<{data:{user:VerifiedUser|null};error:unknown}>};
 from(name:string):any;
};
export async function verifyTriggeredFreeSignup(client:DB, expectedId:string, expectedEmail:string){
 const {data,error}=await client.auth.getUser();
 const user=data.user;
 if(error||!user?.email_confirmed_at||user.id!==expectedId||user.email?.toLowerCase()!==expectedEmail.toLowerCase())throw Error('Open the confirmed email link and sign in to complete setup.');
 const result=await client.from('profile_directory').select('id,user_id,role,primary_role').eq('user_id',user.id).maybeSingle();
 const p=result.data;
 if(result.error||!p||p.user_id!==user.id||!p.id)throw Error('Your email is verified, but your profile is not ready. Please sign in again or contact support.');
 const grants=await client.from('user_roles').select('role').eq('user_id',user.id).eq('is_active',true);
 if(grants.error)throw Error('Unable to verify account access. Please sign in again.');
 const roles=new Set<string>((grants.data||[]).map((x:{role:string})=>x.role));
 const candidate=String(p.primary_role||p.role||'').toLowerCase();
 const role=roles.has(candidate)?candidate:roles.has('seller')?'seller':roles.has('buyer')?'buyer':'';
 if(!role)throw Error('Account permissions are not ready. Please contact support.');
 if(role==='seller'){
   const store=await client.from('store_settings').select('seller_id,subdomain').eq('seller_id',p.id).maybeSingle();
   if(store.error||store.data?.seller_id!==p.id||!store.data?.subdomain)throw Error('Your account is verified, but your free store is not ready. Please contact support.');
 }
 return {role,createdProfile:false,usesSignupWelcomeGuide:false};
}
