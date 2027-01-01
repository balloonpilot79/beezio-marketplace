import React from 'react';
import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const fx=vi.hoisted(()=>({user:{id:'fixture-A'},role:'seller',request:vi.fn(),rows:[] as any[]}));
vi.mock('../contexts/AuthContextMultiRole',()=>({useAuth:()=>({user:fx.user,hasRole:(r:string)=>r===fx.role,loading:false})}));
vi.mock('../utils/advertisingInquiryClient',()=>({advertiserInquiryRequest:fx.request}));
import AdvertisingInquiryPage from './AdvertisingInquiryPage';
import AdminAdvertisingInquiries from './AdminAdvertisingInquiries';
let view:ReactTestRenderer|undefined;
const iso=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
function fixtureRequest(action:string,params:Record<string,string>,body?:any){
 const owner=fx.user.id,role=fx.role;
 if(action==='mine'&&['seller','admin'].includes(role))return {inquiries:fx.rows.filter(r=>r.owner_user_id===owner).map(({contact_email,...r})=>r),more:false};
 if(action==='submit'&&role==='seller'){
   if(body.owner_user_id||body.paid||body.amount_cents||body.subscription_id)throw Error('Unexpected payment or identity field');
   const row={...body,owner_user_id:owner,contact_email:owner+'@beezio-qa.local',status:'submitted',created_at:'2026-12-31T00:00:00Z'};
   fx.rows.push(row);return {id:body.id};
 }
 if(action==='review'&&role==='admin')return {inquiries:fx.rows.filter(r=>r.status===params.status),more:false};
 if(action==='status'&&role==='admin'){
   const row=fx.rows.find(r=>r.id===body.id&&r.status===body.expected_status);
   if(!row)throw Error('Fixture conflict');row.status=body.status;return {id:row.id,status:row.status};
 }
 throw Error('Fixture forbidden action');
}
beforeEach(()=>{
 fx.rows=[];fx.role='seller';fx.user={id:'fixture-A'};fx.request.mockReset().mockImplementation(async(...args:any[])=>fixtureRequest(args[0],args[1],args[2]));
 vi.stubGlobal('fetch',vi.fn(()=>{throw Error('No production network')}));
 vi.stubGlobal('crypto',{randomUUID:vi.fn().mockReturnValueOnce('11111111-1111-4111-8111-111111111111').mockReturnValueOnce('22222222-2222-4222-8222-222222222222')});
 // React-test-renderer does not have an HTML form element. This is an
 // explicit synthetic form adapter, not a browser or actual server.
 vi.stubGlobal('FormData',class { constructor(private form:{fixtureEntries:[string,string][]}){} [Symbol.iterator](){return this.form.fixtureEntries[Symbol.iterator]();} });
});
afterEach(async()=>{if(view)await act(async()=>view!.unmount());vi.unstubAllGlobals();});
async function render(page:'merchant'|'admin'){
 if(view)await act(async()=>view!.unmount());
 await act(async()=>{view=create(<MemoryRouter>{page==='merchant'?<AdvertisingInquiryPage/>:<AdminAdvertisingInquiries/>}</MemoryRouter>);});
}
function tree(){return JSON.stringify(view!.toJSON());}
async function submit(name:string,scope:string,days:number){
 const payload:Record<string,string>={business_name:name,website:'',package_key:scope==='radius'?'daily_deal_week':'undecided',repeat_interest:scope==='radius'?'monthly_interest':'one_time',scope,starts_on:iso(2),ends_on:iso(2+days-1),budget:'50_249',notes:'Fixture only; no publication'};
 if(scope==='radius')Object.assign(payload,{state:'IA',city:'Ankeny',radius_miles:'25'});
 const form=view!.root.findByType('form');
 await act(async()=>form.props.onSubmit({preventDefault(){},currentTarget:{fixtureEntries:Object.entries(payload),reset:vi.fn()}}));
 expect(tree()).toContain('Your inquiry was received.');
 expect(tree()).toContain('No charge, reservation, or ad publication');
}
it('mounted merchants submit independent no-charge inquiries, admin reviews/closes, and owner sees only own state',async()=>{
 await render('merchant');
 expect(tree()).toContain('New advertising inquiry');
 expect(tree()).toContain('Amount due now: $0');
 await submit('Fixture shop A','radius',7);
 expect(tree()).toContain('Fixture shop A');
 expect(tree()).not.toContain('fixture-A@beezio-qa.local');
 fx.user={id:'fixture-B'};await render('merchant');
 expect(tree()).not.toContain('Fixture shop A');
 await submit('Fixture shop B','national',7);
 expect(tree()).toContain('Fixture shop B');expect(tree()).not.toContain('Fixture shop A');
 fx.user={id:'fixture-buyer'};fx.role='buyer';await render('merchant');
 expect(tree()).not.toContain('New advertising inquiry');
 fx.user={id:'fixture-admin'};fx.role='admin';await render('admin');
 expect(tree()).toContain('Fixture shop A');expect(tree()).toContain('Fixture shop B');expect(tree()).toContain('fixture-A@beezio-qa.local');
 let a=view!.root.findAllByType('article').find(x=>x.findAllByType('h2').some(h=>h.children.includes('Fixture shop A')))!;
 await act(async()=>a.findAllByType('button').find(x=>x.children.includes('Mark under review'))!.props.onClick());
 expect(tree()).toContain('No email, booking, ad publication, or charge');
 fx.user={id:'fixture-A'};fx.role='seller';await render('merchant');
 expect(tree()).toContain('Under review');expect(tree()).not.toContain('Fixture shop B');
 fx.user={id:'fixture-admin'};fx.role='admin';await render('admin');
 await act(async()=>view!.root.findByType('select').props.onChange({target:{value:'reviewing'}}));
 await act(async()=>view!.root.findAllByType('button').find(x=>x.children.includes('Close inquiry (no ad)'))!.props.onClick());
 fx.user={id:'fixture-A'};fx.role='seller';await render('merchant');
 expect(tree()).toContain('Closed');expect(tree()).not.toContain('Fixture shop B');
 expect(fx.rows.map(r=>r.status).sort()).toEqual(['closed','submitted']);
 expect(fx.request.mock.calls.every(c=>['mine','submit','review','status'].includes(c[0]))).toBe(true);
 expect(fetch).not.toHaveBeenCalled();
});
