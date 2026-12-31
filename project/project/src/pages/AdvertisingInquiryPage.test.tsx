import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter,StaticRouter} from 'react-router-dom';
import {describe,expect,it,vi,beforeEach} from 'vitest';
const state=vi.hoisted(()=>({user:null as null|{id:string},role:'seller',request:vi.fn()}));
vi.mock('../contexts/AuthContextMultiRole',()=>({useAuth:()=>({user:state.user,hasRole:(r:string)=>r===state.role,loading:false})}));
vi.mock('../utils/advertisingInquiryClient',()=>({advertiserInquiryRequest:state.request}));
import AdvertisingInquiryPage from './AdvertisingInquiryPage';
import AdminAdvertisingInquiries from './AdminAdvertisingInquiries';
const render=()=>renderToStaticMarkup(<StaticRouter location="/pricing?state=IA&city=Ottumwa"><AdvertisingInquiryPage/></StaticRouter>);
describe('advertiser self-service screens',()=>{
  beforeEach(()=>{state.user=null;state.role='seller';state.request.mockReset().mockResolvedValue({inquiries:[],more:false});});
  it('offers signup and sign-in to visitors with no checkout or public form',()=>{
    const html=render();
    expect(html).toContain('Create a free business account');
    expect(html).toContain('No payment, advertising package, or audience is promised.');
    expect(html).not.toContain('name="budget"');
    expect(html).toContain('Optional promotion windows'); expect(html).toContain('Amount due now: $0'); expect(html).toContain('not live prices');
  });
  it('renders merchant fields, no payment controls, prefilled town and state',()=>{
    state.user={id:'seller'};
    const html=render();
    for(const text of ['name="business_name"','name="scope"','name="package_key"','name="repeat_interest"','name="starts_on"','name="ends_on"','name="budget"','Submit inquiry, no charge','My inquiries','Ottumwa','<option selected="">IA'])expect(html).toContain(text);
    expect(html).not.toContain('Continue to PayPal');
    expect(html).toContain('Amount due now: $0'); expect(html).toContain('Nothing renews automatically.');
    expect(html).not.toContain('name="contact_email"');
  });
  it('switches national scope without stale city controls and fetches status via private action',async()=>{
    state.user={id:'seller'};
    let renderer!:ReactTestRenderer;
    await act(async()=>{renderer=create(<MemoryRouter><AdvertisingInquiryPage/></MemoryRouter>);});
    const scope=renderer.root.findAllByType('select').find(x=>x.props.name==='scope')!;
    await act(async()=>scope.props.onChange({target:{value:'national'}}));
    expect(renderer.root.findAllByType('input').some(x=>x.props.name==='city')).toBe(false);
    expect(renderer.root.findAllByType('select').some(x=>x.props.name==='state')).toBe(false);
    expect(state.request).toHaveBeenCalledWith('mine',{page:'0'},undefined,expect.any(AbortSignal));
    renderer.unmount();
  });
  it('shows only single-town reference rates and auto-computes selected dates',async()=>{
    state.user={id:'seller'};
    let renderer!:ReactTestRenderer;
    await act(async()=>{renderer=create(<MemoryRouter><AdvertisingInquiryPage/></MemoryRouter>);});
    const byName=(kind:string,name:string)=>renderer.root.findAllByType(kind).find(x=>x.props.name===name)!;
    await act(async()=>byName('select','package_key').props.onChange({target:{value:'daily_deal_week'}}));
    await act(async()=>byName('input','starts_on').props.onChange({target:{value:'2027-03-04'}}));
    expect(byName('input','ends_on').props.value).toBe('2027-03-10'); expect(byName('input','ends_on').props.readOnly).toBe(true);
    expect(JSON.stringify(renderer.toJSON())).toContain('$20 proposed single-town rate');
    await act(async()=>byName('select','scope').props.onChange({target:{value:'national'}}));
    expect(JSON.stringify(renderer.toJSON())).toContain('A wider-area quote is required'); expect(JSON.stringify(renderer.toJSON())).not.toContain('$20 proposed single-town rate');
    renderer.unmount();
  });
  it('admin queue renders explicit non-billing transitions and private review status',async()=>{
    state.user={id:'admin'};state.role='admin';
    state.request.mockResolvedValue({inquiries:[{id:'sample',business_name:'Review sample',scope:'state',state:'IA',starts_on:'2027-01-01',ends_on:'2027-01-07',budget:'undecided',notes:'Private details',status:'submitted',created_at:'2026-12-31T15:00:00Z',contact_email:'merchant@example.com'}],more:false});
    let renderer!:ReactTestRenderer;
    await act(async()=>{renderer=create(<MemoryRouter><AdminAdvertisingInquiries/></MemoryRouter>);});
    expect(JSON.stringify(renderer.toJSON())).toContain('merchant@example.com');
    const review=renderer.root.findAllByType('button').find(x=>x.children.join('')==='Mark under review')!;
    await act(async()=>review.props.onClick());
    expect(state.request).toHaveBeenCalledWith('status',{}, {id:'sample',expected_status:'submitted',status:'reviewing'});
    expect(JSON.stringify(renderer.toJSON())).toContain('No email, booking, ad publication, or charge was made.');
    renderer.unmount();
  });
});
