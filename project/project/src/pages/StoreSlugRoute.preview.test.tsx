import { act,create,type ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter,Route,Routes,useLocation } from 'react-router-dom';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import StoreSlugRoute from './StoreSlugRoute';
import StoreSlugCustomPageRoute from './StoreSlugCustomPageRoute';

const fixture=vi.hoisted(()=>({
 from:vi.fn(()=>{throw Error('Legacy private table must not be queried in preview')}),
 request:vi.fn(),
 track:vi.fn(),
}));
vi.mock('../lib/supabase',()=>({supabase:{from:fixture.from}}));
vi.mock('../lib/publicStoreRequest',()=>({requestPublicStore:fixture.request}));
vi.mock('../lib/businessDirectoryAnalytics',()=>({trackBusinessDirectoryEvent:fixture.track}));
vi.mock('../lib/businessFollows',()=>({trackFollowActivity:fixture.track}));
vi.mock('../lib/initialStorePreview',()=>({initialStorePreview:()=>undefined}));
vi.mock('./StoreCustomPageView',()=>({default:()=>null}));
vi.mock('./SellerStorePage',()=>({default:({sellerId}:{sellerId:string})=><p>Verified public seller {sellerId}</p>}));
vi.mock('./AffiliateStorePage',()=>({default:()=>null}));
vi.mock('./SellerAboutPage',()=>({default:()=>null}));
vi.mock('./AffiliateAboutPage',()=>({default:()=>null}));
const id='98de4a11-f43d-4af9-9bf8-5b38f13c5e67';
let rendered:ReactTestRenderer|undefined;
beforeEach(()=>{
 vi.stubEnv('VITE_RELEASE_PREVIEW','true');
 vi.stubGlobal('window',{setTimeout,clearTimeout});
 fixture.from.mockClear();fixture.track.mockClear();fixture.request.mockReset();
});
afterEach(()=>{
 if(rendered)act(()=>rendered?.unmount());rendered=undefined;
 vi.unstubAllGlobals();vi.unstubAllEnvs();
});
async function render(){
 await act(async()=>{rendered=create(<MemoryRouter initialEntries={['/store/christiansicecream']}><Routes><Route path="/store/:storeSlug" element={<StoreSlugRoute/>}/></Routes></MemoryRouter>);});
 await act(async()=>{});
 return JSON.stringify(rendered?.toJSON());
}
it('opens a verified public storefront in preview without credentials or direct table fallback',async()=>{
 fixture.request.mockResolvedValue({ok:true,seller_id:id,store_slug:'christiansicecream'});
 const fetcher=vi.fn(async(_url:string,_options?:RequestInit)=>Response.json({ok:true,store_type:'seller',store_id:id,store_name:"Christian's Ice Cream"}));
 vi.stubGlobal('fetch',fetcher);
 expect(await render()).toContain('Verified public seller');
 expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:'omit'});
 expect(fixture.from).not.toHaveBeenCalled();
 expect(fixture.track).not.toHaveBeenCalled();
});
it('can recover an unavailable resolver only from an exact public seller projection',async()=>{
 const fetcher=vi.fn(async()=>new Response(null,{status:403}));vi.stubGlobal('fetch',fetcher);
 fixture.request.mockResolvedValue({ok:true,seller_id:id,store_slug:'christiansicecream',seller:{full_name:"Christian's Ice Cream"}});
 expect(await render()).toContain('Verified public seller');
 expect(fixture.from).not.toHaveBeenCalled();expect(fixture.track).not.toHaveBeenCalled();
});
it('an unavailable mismatched projection is not represented as a deleted store and never reads legacy tables',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:503})));
 fixture.request.mockResolvedValue({ok:true,seller_id:id,store_slug:'other-store'});
 const result=await render();expect(result).toContain('temporarily unavailable');expect(result).not.toContain('Store Not Found');
 expect(fixture.from).not.toHaveBeenCalled();
});
it('an authoritative public 404 stays not found and does not use an old projection',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:404})));
 fixture.request.mockResolvedValue({ok:true,seller_id:id,store_slug:'christiansicecream'});
 expect(await render()).toContain('Store Not Found');expect(fixture.from).not.toHaveBeenCalled();
});

it.each([['about','#store-about'],['menu','#store-menu']])('Christian preview %s link uses the actual public storefront section rather than sensitive fallback',async(page,anchor)=>{
 function Target(){const loc=useLocation();return <p>{loc.pathname+loc.search+loc.hash}</p>}
 await act(async()=>{rendered=create(<MemoryRouter initialEntries={['/store/christiansicecream/'+page+'?city=Ottumwa&state=IA']}><Routes>
  <Route path="/store/:storeSlug/about" element={<StoreSlugRoute mode="about"/>}/>
  <Route path="/store/:storeSlug/:pageSlug" element={<StoreSlugCustomPageRoute/>}/>
  <Route path="/store/:storeSlug" element={<Target/>}/>
 </Routes></MemoryRouter>);});
 expect(JSON.stringify(rendered?.toJSON())).toContain('/store/christiansicecream?city=Ottumwa&state=IA'+anchor);
 expect(fixture.from).not.toHaveBeenCalled();expect(fixture.request).not.toHaveBeenCalled();
});
