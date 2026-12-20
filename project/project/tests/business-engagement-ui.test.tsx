import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {afterEach,expect,it,vi} from 'vitest';
import BusinessEngagement,{countBusinessShare} from '../src/components/BusinessEngagement';
vi.mock('../src/lib/supabase',()=>({supabase:{auth:{getSession:async()=>({data:{session:{access_token:'test-session'}}})}}}));
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('batches storefronts, shows truthful totals, and updates duplicate cards after save',async()=>{
 vi.useFakeTimers();
 const request=vi.fn(async(_url:string,init:RequestInit)=>{
  const body=JSON.parse(String(init.body));
  const a={key:'store:shop-one',likes:body.action==='like'?1:0,shares:body.action==='share'?1:0,liked:body.action==='like'};
  const b={key:'store:shop-two',likes:8,shares:2,liked:false};
  return {ok:true,json:async()=>({counts:body.action==='read'?[a,b]:[a]})};
 });
 vi.stubGlobal('fetch',request);
 let view!:ReactTestRenderer;
 await act(async()=>{view=create(<><BusinessEngagement url="/store/shop-one" title="One" /><BusinessEngagement url="/store/shop-one?ref=abc" title="One duplicate" /><BusinessEngagement url="/store/shop-two" title="Two" /></>);await vi.advanceTimersByTimeAsync(40);});
 await act(async()=>{await vi.advanceTimersByTimeAsync(40);});
 expect(request).toHaveBeenCalledTimes(1);
 expect(JSON.parse(request.mock.calls[0][1].body as string)).toEqual({action:'read',keys:['store:shop-one','store:shop-two']});
 expect(view.root.findByProps({'aria-label':'Like Two (8 likes)'})).toBeTruthy();
 await act(async()=>view.root.findByProps({'aria-label':'Like One (0 likes)'}).props.onClick());
 expect(view.root.findByProps({'aria-label':'Unlike One duplicate (1 like)'}).props['aria-pressed']).toBe(true);
 await act(async()=>{await countBusinessShare('https://beezio.co/store/shop-one?bzshare=2');});
 expect(view.root.findAllByType('span').filter(n=>n.children.includes('1 share'))).toHaveLength(2);
 act(()=>view.unmount());
});
