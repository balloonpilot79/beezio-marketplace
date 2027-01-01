import React from 'react';
import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const fx=vi.hoisted(()=>({params:new URLSearchParams('kind=vehicle&category=trucks&state=IA&city=Ottumwa&zip=52501'),
  roles:['seller'], owner:'owner-one', rpc:vi.fn(), rows:[] as any[], verification:[] as any[], fields:new Map<string,string>(), setParams:vi.fn()}));
vi.mock('react-router-dom',()=>({useSearchParams:()=>[fx.params,fx.setParams],Link:({children,to}:any)=><a href={to}>{children}</a>}));
vi.mock('../contexts/AuthContextMultiRole',()=>({useAuth:()=>({user:{id:fx.owner},hasRole:(r:string)=>fx.roles.includes(r)})}));
vi.mock('./ClassifiedInventoryImport',()=>({default:()=>null}));
vi.mock('../components/ImageUploader',()=>({default:({onImageUpload}:any)=><button type="button" onClick={()=>onImageUpload('https://example.invalid/fixture.jpg')}>Fixture image</button>}));
vi.mock('../lib/supabase',()=>({supabase:{
  rpc:fx.rpc,
  from:(table:string)=>{const q={select:()=>q,eq:()=>q,order:()=>q,range:()=>q,abortSignal:async()=>({data:table==='classified_verifications'?fx.verification:fx.rows,error:null})};return q;}
}}));
import ManageClassifiedListings from './ManageClassifiedListings';
let view:ReactTestRenderer|undefined;
const data=(overrides:Record<string,unknown>={})=>({id:'00000000-0000-4000-8000-000000000001',kind:'vehicle',category:'trucks',owner_id:fx.owner,title:'Fixture vehicle',description:'Fixture description',price_cents:123400,city:'Ottumwa',state:'IA',zip:'52501',county:'',address:'',photos:['https://example.invalid/old.jpg'],details:{make:'Example',model:'Example',year:'2020',mileage:'12000',condition:'Used'},agent_name:'Fixture',contact_email:'fixture@example.invalid',contact_phone:'',external_url:'',test_drive_url:'',private_owner:true,availability:'available',moderation:'approved',reach:'local',radius_miles:null,targets:[],expires_at:'2099-01-01',...overrides});
const config={property_targeting_enabled:false,max_radius:250,fees_enabled:false,listing_cents:500,expanded_reach_cents:500,featured_cents:500,free_listings:5};
const button=(text:string)=>view!.root.findAllByType('button').find(x=>x.children.includes(text))!;
const click=async(text:string)=>{await act(async()=>button(text).props.onClick());};
const form=()=>view!.root.findByType('form');
const submit=()=>form().props.onSubmit({preventDefault(){},currentTarget:{}});
const saves=()=>fx.rpc.mock.calls.filter(x=>x[0]==='classified_save');
beforeEach(()=>{
 fx.params=new URLSearchParams('kind=vehicle&category=trucks&state=IA&city=Ottumwa&zip=52501');fx.roles=['seller'];fx.owner='owner-one';fx.rows=[];fx.verification=[];
 fx.rpc.mockReset().mockImplementation((name:string)=>name==='classified_reach_options'?{single:()=>({abortSignal:async()=>({data:config,error:null})})}:name==='classified_owner_credit_balance'?{abortSignal:async()=>({data:0,error:null})}:Promise.resolve({data:'saved-id',error:null}));
 fx.fields=new Map(Object.entries({title:'Fixture truck',description:'Synthetic fixture',price:'1000',city:'Fairfield',state:'IA',zip:'52556',year:'2020',make:'Example',model:'X',mileage:'1000',condition:'Used',reach:'local',availability:'available',agent_name:'Fixture seller',contact_email:'',owner_attestation:'on',photo_attestation:'on'}));
 vi.stubGlobal('FormData',class {get(k:string){return fx.fields.get(k)||null;}});
 vi.stubGlobal('window',{scrollTo:vi.fn()});
 vi.stubGlobal('fetch',vi.fn(()=>{throw Error('Network forbidden');}));
});
afterEach(async()=>{if(view)await act(async()=>view!.unmount());vi.unstubAllGlobals();});
async function mount(){await act(async()=>{view=create(<ManageClassifiedListings/>);});}
it('opens the selected real listing editor, defaults town and category, validates photos/contact, submits editable values only once for review',async()=>{
 await mount(); await click('List my vehicle');
 expect(view!.root.findAllByType('select')[0].props.value).toBe('trucks');
 expect(view!.root.findByProps({name:'city'}).props.defaultValue).toBe('Ottumwa');
 expect(view!.root.findByProps({name:'zip'}).props.defaultValue).toBe('52501');
 await act(async()=>submit());expect(saves()).toHaveLength(0);
 await click('Fixture image');await act(async()=>submit());expect(saves()).toHaveLength(0);
 fx.fields.set('contact_email','fixture@example.invalid');fx.fields.set('photo_attestation','');
 await act(async()=>submit());expect(saves()).toHaveLength(0);
 fx.fields.set('photo_attestation','on');
 let resolve!: (v:any)=>void;
 fx.rpc.mockImplementation((name:string)=>name==='classified_save'?new Promise(r=>{resolve=r;}):name==='classified_reach_options'?{single:()=>({abortSignal:async()=>({data:config,error:null})})}:{abortSignal:async()=>({data:0,error:null})});
 await act(async()=>{void submit();void submit();});expect(saves()).toHaveLength(1);
 expect(saves()[0][1]).toMatchObject({listing_id:null,fields:{kind:'vehicle',category:'trucks',private_owner:true,owner_attestation:true,city:'Fairfield',state:'IA',zip:'52556',price_cents:100000,external_url:'',test_drive_url:''}});
 expect(saves()[0][1].fields).not.toHaveProperty('owner_id');expect(saves()[0][1].fields).not.toHaveProperty('moderation');
 await act(async()=>{resolve({data:'saved-id',error:null});});
 expect(JSON.stringify(view!.toJSON())).toContain('Listing submitted for review');
 expect(fetch).not.toHaveBeenCalled();
});
it('requires a verified professional, preserves approved owner edit ID, and resets the editor on owner/kind change',async()=>{
 fx.rows=[data()]; await mount();
 expect(button('Add dealership listing')).toBeUndefined();
 expect(view!.root.findAllByType('a').some(a=>a.children.join('').includes('View & share'))).toBe(true);
 await click('Edit');expect(view!.root.findByProps({name:'title'}).props.defaultValue).toBe('Fixture vehicle');
 fx.owner='owner-two';fx.rows=[];await act(async()=>view!.update(<ManageClassifiedListings/>));
 expect(view!.root.findAllByProps({name:'title'})).toHaveLength(0);expect(JSON.stringify(view!.toJSON())).not.toContain('Fixture vehicle');
 fx.verification=[{kind:'vehicle',status:'verified',business_name:'Fixture Dealer'}];
 fx.owner='owner-three';await act(async()=>view!.update(<ManageClassifiedListings/>));
 await click('Add dealership listing');expect(view!.root.findAllByProps({name:'owner_attestation'})).toHaveLength(0);
 fx.params=new URLSearchParams('kind=property&category=rentals&state=IA&city=Ottumwa');
 await act(async()=>view!.update(<ManageClassifiedListings/>));
 expect(button('List my property or rental')).toBeDefined();expect(view!.root.findAllByProps({name:'title'})).toHaveLength(0);
 fx.roles=['buyer'];await act(async()=>view!.update(<ManageClassifiedListings/>));
 expect(button('List my property or rental')).toBeUndefined();
 expect(saves()).toHaveLength(0);
});
it('never labels an unconfirmed submission as published or retries a potentially committed insert',async()=>{
 await mount();await click('List my vehicle');await click('Fixture image');fx.fields.set('contact_email','fixture@example.invalid');
 fx.rpc.mockRejectedValueOnce(new Error('network interrupted'));
 const staleSubmit = form().props.onSubmit;
 await act(async()=>submit());
 await act(async()=>staleSubmit({preventDefault(){},currentTarget:{}}));
 await act(async()=>submit());
 expect(saves()).toHaveLength(1);expect(button('Submit for review').props.disabled).toBe(true);
 expect(JSON.stringify(view!.toJSON())).toContain('Submission could not be confirmed');
 expect(button('Check my listings')).toBeDefined();
});
it('does not expose share links for in-review or unavailable listings',async()=>{
 fx.rows=[data({moderation:'review'}),data({id:'two',availability:'unavailable'}),data({id:'three',expires_at:null})];
 await mount();expect(view!.root.findAllByType('a').some(a=>a.children.join('').includes('View & share'))).toBe(false);
});

it('sends an edit of the exact owned record for review and permits correction after a confirmed SQL rejection',async()=>{
 fx.rows=[data()];await mount();await click('Edit');fx.fields.set('contact_email','fixture@example.invalid');
 fx.rpc.mockResolvedValueOnce({data:null,error:{code:'P0001',message:'Correct listing details.'}});
 await act(async()=>submit());expect(saves()).toHaveLength(1);expect(button('Submit for review').props.disabled).toBe(false);
 expect(JSON.stringify(view!.toJSON())).toContain('Correct listing details.');
 fx.rpc.mockResolvedValueOnce({data:'saved-id',error:null});
 await act(async()=>submit());expect(saves()).toHaveLength(2);
 expect(saves()[1][1]).toMatchObject({listing_id:'00000000-0000-4000-8000-000000000001',fields:{kind:'vehicle',private_owner:true,owner_attestation:true}});
 expect(saves()[1][1].fields).not.toHaveProperty('moderation');
});
