import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({auth:{} as any, navigate:vi.fn(),showModal:vi.fn(),close:vi.fn(),email:vi.fn()}));
vi.mock('../contexts/AuthContextMultiRole',()=>({useAuth:()=>mocks.auth}));
vi.mock('react-router-dom',()=>({useLocation:()=>({pathname:'/account'}),useNavigate:()=>mocks.navigate}));
vi.mock('../utils/freeHostingSignup',()=>({freeHostingSignup:true}));
vi.mock('../services/businessWelcomeClient',()=>({requestBusinessWelcome:mocks.email}));
import Guide from './SignupWelcomeGuide';
let view:ReactTestRenderer;
let saved:Map<string,string>;
const mount=()=>act(async()=>{view=create(<Guide/>,{createNodeMock:element=>element.type==='dialog'?{open:false,showModal:mocks.showModal,close:mocks.close}:null});});
function button(label:string){return view.root.findAllByType('button').find(x=>x.children.includes(label))!;}
beforeEach(()=>{
 vi.clearAllMocks();saved=new Map();
 mocks.auth={loading:false,user:{id:'qa-a',created_at:'2027-01-01',email_confirmed_at:'2027-01-01',user_metadata:{account_type:'buyer'}},session:{access_token:'fake'},userRoles:['buyer']};
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('unavailable')));
 vi.stubGlobal('localStorage',{getItem:vi.fn((k:string)=>saved.get(k)??null),setItem:vi.fn((k:string,v:string)=>saved.set(k,v))});
});
afterEach(async()=>{if(view)await act(async()=>view.unmount());vi.unstubAllGlobals();});
it('lets a confirmed shopper continue without reaching the disabled welcome endpoint',async()=>{
 await mount();expect(mocks.showModal).toHaveBeenCalled();expect(JSON.stringify(view.toJSON())).not.toContain('email this same guide');
 await act(async()=>button('Continue to Beezio').props.onClick());
 expect(view.toJSON()).toBeNull();expect(saved.get('beezio-welcome-seen-v1:qa-a')).toBe('1');
 expect(fetch).not.toHaveBeenCalled();expect(mocks.email).not.toHaveBeenCalled();
});
it('lets a verified business open its storefront even when storage is blocked',async()=>{
 mocks.auth.user.user_metadata.account_type='business';mocks.auth.userRoles=['seller'];
 vi.stubGlobal('localStorage',{getItem:()=>{throw Error('denied')},setItem:()=>{throw Error('denied')}});
 await mount();await act(async()=>button('Customize My Store').props.onClick());
 expect(view.toJSON()).toBeNull();expect(mocks.navigate).toHaveBeenCalledWith('/store-builder');expect(fetch).not.toHaveBeenCalled();
});
it('respects only own device dismissal; does not grant access to unconfirmed or ungranted users',async()=>{
 saved.set('beezio-welcome-seen-v1:qa-other','1');
 await mount();expect(button('Continue to Beezio')).toBeTruthy();
 await act(async()=>button('Continue to Beezio').props.onClick());
 await act(async()=>view.unmount());await mount();expect(view.toJSON()).toBeNull();
 mocks.auth.user.id='qa-new';mocks.auth.user.email_confirmed_at=null;
 await act(async()=>view.update(<Guide/>));expect(view.toJSON()).toBeNull();
 mocks.auth.user.email_confirmed_at='2027-01-01';mocks.auth.userRoles=[];
 await act(async()=>view.update(<Guide/>));expect(view.toJSON()).toBeNull();
});
