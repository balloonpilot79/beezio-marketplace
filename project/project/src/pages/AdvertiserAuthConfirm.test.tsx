import React from 'react';
import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const fx=vi.hoisted(()=>{
  vi.stubEnv('VITE_FREE_HOSTING_SIGNUP','true');
  return {verify:vi.fn(),session:vi.fn(),getUser:vi.fn(),navigate:vi.fn(),resend:vi.fn(),role:'seller',profileOwner:'fixture-user',values:new Map<string,string>()};
});
vi.mock('../lib/supabase',()=>({supabase:{
  auth:{verifyOtp:fx.verify,getSession:fx.session,getUser:fx.getUser},
  from:(table:string)=>{
    const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:table==='profile_directory'?{id:'fixture-profile',user_id:fx.profileOwner,role:'seller',primary_role:'seller'}:table==='store_settings'?{seller_id:'fixture-profile',subdomain:'fixture-store'}:null,error:null}),
      then:(resolve:(x:unknown)=>void)=>resolve({data:table==='user_roles'&&fx.role?[{role:fx.role}]:[],error:null})};
    return q;
  }
}}));
vi.mock('../contexts/AuthContextMultiRole',()=>({useAuth:()=>({user:null,profile:null,resendVerificationEmail:fx.resend})}));
vi.mock('../services/transactionalEmailClient',()=>({sendWelcomeEmail:vi.fn()}));
vi.mock('../services/signupVerificationClient',()=>({confirmSignupEmail:vi.fn()}));
vi.mock('react-router-dom',()=>({useNavigate:()=>fx.navigate,Link:({children}:any)=><a>{children}</a>}));
import AuthConfirmPage from './AuthConfirmPage';
const user={id:'fixture-user',email:'fixture@beezio-qa.local',email_confirmed_at:'2026-12-31',user_metadata:{role:'seller'}};
let view:ReactTestRenderer|undefined;
beforeEach(()=>{
  vi.useFakeTimers();fx.values.clear();fx.role='seller';fx.profileOwner=user.id;
  fx.verify.mockReset().mockResolvedValue({data:{user},error:null});
  fx.session.mockReset().mockResolvedValue({data:{session:{user}},error:null});
  fx.getUser.mockReset().mockResolvedValue({data:{user},error:null});fx.navigate.mockReset();
  vi.stubEnv('VITE_ADVERTISING_INQUIRIES_ENABLED','true');vi.stubEnv('VITE_PAYMENTS_ENABLED','false');
  vi.stubGlobal('window',{location:{search:'?flow=signup&token_hash=fixture-hash&share_next=%2Fbusiness%2Fpromotions',hash:''},setTimeout,clearTimeout,setInterval,clearInterval});
  vi.stubGlobal('localStorage',{getItem:(k:string)=>fx.values.get(k)||null,setItem:(k:string,v:string)=>fx.values.set(k,v),removeItem:(k:string)=>fx.values.delete(k)});
  vi.stubGlobal('fetch',vi.fn(()=>{throw new Error('Network forbidden')}));
});
afterEach(async()=>{if(view)await act(async()=>view!.unmount());vi.useRealTimers();vi.unstubAllGlobals();vi.unstubAllEnvs();});
async function confirm(){
  await act(async()=>{view=create(<AuthConfirmPage/>);});
  expect(fx.verify).not.toHaveBeenCalled();
  await act(async()=>view!.root.findAllByType('button').find(x=>x.children.includes('Confirm my email'))!.props.onClick());
  await act(async()=>{await vi.advanceTimersByTimeAsync(1400);});
  expect(fetch).not.toHaveBeenCalled();
}
it('uses real free-trigger verification and routes the confirmed seller to the inquiry form',async()=>{
  await confirm();
  expect(fx.getUser).toHaveBeenCalled();
  expect(fx.verify).toHaveBeenCalledExactlyOnceWith({token_hash:'fixture-hash',type:'email'});
  expect(fx.navigate).toHaveBeenCalledWith('/business/promotions',{replace:true});
});
it('rejects merchant-return hint when database grants only buyer despite seller metadata',async()=>{
  fx.role='buyer';
  await confirm();
  expect(fx.navigate).toHaveBeenCalledWith('/dashboard?section=buyer',{replace:true});
});
it('does not navigate to an inquiry or bootstrap when verified user does not own the profile',async()=>{
  fx.profileOwner='other-user';
  await confirm();
  expect(fx.navigate).not.toHaveBeenCalled();
  expect(JSON.stringify(view!.toJSON())).toContain('profile is not ready');
});
it('does not preserve inquiry return if payments are enabled or review flag is off',async()=>{
  vi.stubEnv('VITE_PAYMENTS_ENABLED','true');
  await confirm();expect(fx.navigate).toHaveBeenCalledWith('/dashboard',{replace:true});
});

it('returns a confirmed seller to the selected classified listing form, not a generic dashboard',async()=>{
 const listing='/business/listings?kind=vehicle&category=trucks&state=IA&city=Ottumwa&zip=52501';
 window.location.search='?flow=signup&token_hash=fixture-hash&share_next='+encodeURIComponent(listing);
 await confirm();expect(fx.navigate).toHaveBeenCalledWith(listing,{replace:true});
});
