import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';

const f = vi.hoisted(()=>({seller:vi.fn(),admin:vi.fn(),verified:vi.fn(),db:vi.fn(),session:vi.fn()}));
vi.mock('../netlify/functions/_lib/auth',()=>({requireAdmin:f.admin,requireSellerOrAdmin:f.seller,assertEmailVerified:f.verified}));
vi.mock('../netlify/functions/_lib/supabase',()=>({createSupabaseAdmin:f.db}));
vi.mock('../src/lib/supabase',()=>({supabase:{auth:{getSession:f.session}}}));

import { handler, readGiveawayArtwork } from '../netlify/functions/business-giveaway-claim';
import { businessGiveawayClaimOpen, businessGiveawayFields } from '../shared/businessGiveawayClaim';
import { BusinessGiveawayClaim, BusinessGiveawayReview } from '../src/components/BusinessGiveawayClaim';

const artwork = Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4,5,6,7,8]).toString('base64');
const event = (method = 'POST', body = {amount:'25.50',endDate:'2027-02-14',confirmsArtwork:true,artwork},queryStringParameters: unknown = {}) => (
  {httpMethod:method,headers:{},queryStringParameters,body:JSON.stringify(body)} as any);
const invoke = async (...args: Parameters<typeof event>) => await handler(event(...args),{} as any) as any;
const success = (data:unknown)=>Promise.resolve({data,error:null});
const upload=vi.fn(),remove=vi.fn(),rpc=vi.fn();

beforeEach(()=>{
 vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-31T20:00:00Z'));
 f.seller.mockResolvedValue({userId:'signed-user'});
 f.admin.mockResolvedValue({userId:'admin-user'});
 f.session.mockResolvedValue({data:{session:{access_token:'preview-session'}}});
 f.verified.mockImplementation(()=>undefined);
 upload.mockResolvedValue({data:{},error:null});remove.mockResolvedValue({data:[],error:null});
 rpc.mockImplementation((name:string)=>success(name==='following_profile'?'linked-owner':'claimed'));
 f.db.mockReturnValue({rpc,auth:{admin:{getUserById:()=>success({user:{email:'verified'}})}},
   from:()=>({select:()=>({eq:()=>({maybeSingle:()=>success(null)})})}),
   storage:{from:()=>({upload,remove})}});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();vi.resetAllMocks();});

it('closes after all of January 31 Central but permits a later end date',()=>{
 expect(businessGiveawayClaimOpen(Date.parse('2027-02-01T05:59:59.999Z'))).toBe(true);
 expect(businessGiveawayClaimOpen(Date.parse('2027-02-01T06:00:00Z'))).toBe(false);
 expect(businessGiveawayFields({amount:'25.00',endDate:'2027-02-20',confirmsArtwork:true},'2027-01-31')).toEqual({cents:2500,endDate:'2027-02-20'});
 for(const endDate of ['2027-01-31','2027-02-29','2027-2-15','bad']) expect(businessGiveawayFields({amount:'25.00',endDate,confirmsArtwork:true},'2027-01-31')).toBeNull();
 expect(businessGiveawayFields({amount:'24.99',endDate:'2027-02-20',confirmsArtwork:true},'2027-01-31')).toBeNull();
});

it('rejects fake image formats and oversized encoded images',()=>{
 expect(readGiveawayArtwork(artwork)?.mime).toBe('image/png');
 expect(readGiveawayArtwork(Buffer.from('<svg onload=bad></svg>').toString('base64'))).toBeNull();
 expect(readGiveawayArtwork('A'.repeat(1400000))).toBeNull();
});

it('claims a free spot only for the authenticated owner with a valid image and dates',async()=>{
 const result=await invoke('POST',{amount:'25.50',endDate:'2027-02-14',confirmsArtwork:true,artwork,owner_id:'impersonated',city:'wrong'} as any);
 expect(result.statusCode).toBe(201);
 expect(f.verified).toHaveBeenCalledOnce();
 expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^linked-owner\/.+\.png$/),expect.any(Buffer),{contentType:'image/png',upsert:false});
 expect(rpc).toHaveBeenLastCalledWith('claim_business_giveaway',{owner_id:'linked-owner',gift_cents:2550,gift_end:'2027-02-14',artwork:expect.stringMatching(/^linked-owner\//)});
 expect(remove).not.toHaveBeenCalled();
});

it('will not upload once claims are closed',async()=>{
 vi.setSystemTime(new Date('2027-02-01T06:00:00Z'));
 expect((await invoke()).statusCode).toBe(410);
 expect(upload).not.toHaveBeenCalled();
});

it('cleans up unaccepted images when the profile is missing or the owner already has a claim',async()=>{
 for(const status of ['already','profile']) {
  rpc.mockImplementation((name:string)=>success(name==='following_profile'?'linked-owner':status));
  expect((await invoke()).statusCode).toBe(409);
  expect(remove).toHaveBeenLastCalledWith([upload.mock.calls.at(-1)![0]]);
 }
});

it('does not expose review records to a business account',async()=>{
 f.admin.mockRejectedValue({statusCode:403});
 expect((await invoke('GET',undefined,{view:'review'})).statusCode).toBe(403);
 expect(f.db).not.toHaveBeenCalled();
});

it('shows the photo, amount and requested end form only after business page setup',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({open:true,claim:null}))));
 let view:ReactTestRenderer;
 await act(async()=>{view=create(<BusinessGiveawayClaim ready={false}/>);});
 expect(view!.root.findAllByType('form')).toHaveLength(0);
 await act(async()=>{view!.update(<BusinessGiveawayClaim ready/>);});
 expect(view!.root.findByProps({name:'amount'}).props.min).toBe('25');
 expect(view!.root.findByProps({name:'artwork'}).props.required).toBe(true);
 expect(view!.root.findByProps({name:'endDate'}).props.max).toBeUndefined();
 await act(async()=>view!.unmount());
});

it('renders the admin review queue, then loads a pending upload with artwork',async()=>{
 const claim={id:'c1',business_name:'Local merchant',store_slug:'local-merchant',city:'Ottumwa',state:'IA',prize_cents:2500,requested_end:'2027-02-14',claimed_at:'2027-01-31',artwork:'https://example.com/signed-photo.jpg'};
 const fetchMock=vi.fn(async(input:string)=>new Response(JSON.stringify(input.includes('view=review') ? {claims:[claim],more:false} : {})));
 vi.stubGlobal('fetch',fetchMock);
 let view:ReactTestRenderer;
 await act(async()=>{view=create(<BusinessGiveawayReview/>);});
 expect(fetchMock).not.toHaveBeenCalled();
 const load=view!.root.findAllByType('button').find(b=>b.props.children==='Load giveaway requests');
 expect(load).toBeDefined();
 await act(async()=>{load!.props.onClick();});
 expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/business-giveaway-claim?view=review&page=1',expect.objectContaining({headers:{Authorization:'Bearer preview-session'}}));
 expect(view!.root.findByType('img').props.src).toBe(claim.artwork);
 expect(view!.root.findAllByType('a').some(a=>a.props.children==='Local merchant')).toBe(true);
 await act(async()=>view!.unmount());
});

it('submits the selected PNG from the merchant form and confirms private review',async()=>{
 const art=new File([Buffer.from(artwork,'base64')],'promotion.png',{type:'image/png'});
 const values=new Map<string,string|File>([['artwork',art],['amount','25.50'],['endDate','2027-02-14'],['confirmsArtwork','on']]);
 vi.stubGlobal('FormData',class {get(name:string){return values.get(name)??null;}});
 const fetchMock=vi.fn(async(_input:string, opts?:RequestInit)=>opts?.method==='POST'
  ? new Response(JSON.stringify({claimed:true}),{status:201})
  : new Response(JSON.stringify({open:true,claim:null})));
 vi.stubGlobal('fetch',fetchMock);
 let view:ReactTestRenderer;
 await act(async()=>{view=create(<BusinessGiveawayClaim ready/>);});
 await act(async()=>{view!.root.findByType('form').props.onSubmit({preventDefault:()=>{},currentTarget:{}});});
 expect(fetchMock).toHaveBeenCalledWith('/.netlify/functions/business-giveaway-claim',expect.objectContaining({method:'POST',body:JSON.stringify({amount:'25.50',endDate:'2027-02-14',artwork,confirmsArtwork:true})}));
 expect(view!.root.findByProps({role:'status'}).props.children[0]).toContain('awaiting Beezio review');
 expect(view!.root.findAllByType('form')).toHaveLength(0);
 await act(async()=>view!.unmount());
});
