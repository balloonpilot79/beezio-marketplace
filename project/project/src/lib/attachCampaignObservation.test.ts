import {afterEach,expect,it,vi} from 'vitest';
import {attachCampaignObservation} from './attachCampaignObservation';
const id='00000000-0000-4000-8000-000000000101';
class FakeElement {
  card:FakeCard|null=null; isConnected=true;
  closest(selector:string){return selector.startsWith('a[')?(this instanceof FakeAnchor?this:null):this.card;}
}
class FakeImage extends FakeElement {complete=true;naturalWidth=640;}
class FakeAnchor extends FakeElement {href='https://beezio.co/deals/'+id+'?ref=not-for-measurement';}
class FakeCard extends FakeElement {
  image=new FakeImage();
  constructor(){super();this.card=this;this.image.card=this;}
  getAttribute(){return id;}
  querySelector(){return this.image;}
  matches(){return true;}
}
class FakeMouse { constructor(readonly target:FakeElement,readonly isTrusted:boolean,readonly button=0){} }
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('actual observer adapter only emits qualifying, deduplicated callback signals and never sends network data',()=>{
 vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']});
 let intersections:((entries:unknown[])=>void)|undefined,mutate:()=>void=()=>{};
 class IO {constructor(cb:(entries:unknown[])=>void){intersections=cb;}observe(){}unobserve(){}disconnect(){}}
 class MO {constructor(cb:()=>void){mutate=cb;}observe(){}disconnect(){}}
 const listeners=new Map<string,(e:any)=>void>(),docListeners=new Map<string,()=>void>(),doc={
   visibilityState:'visible',addEventListener:(n:string,cb:()=>void)=>docListeners.set(n,cb),
   removeEventListener:(n:string)=>docListeners.delete(n),
 };
 const card=new FakeCard(),link=new FakeAnchor();link.card=card;
 const current=[card],root={
   querySelectorAll:()=>current,contains:(element:FakeElement)=>current.includes(element as FakeCard),
   addEventListener:(n:string,cb:(e:any)=>void)=>listeners.set(n,cb),removeEventListener:(n:string)=>listeners.delete(n),
 };
 const fetch=vi.fn(),signals=vi.fn();
 vi.stubGlobal('Element',FakeElement);vi.stubGlobal('HTMLImageElement',FakeImage);vi.stubGlobal('HTMLAnchorElement',FakeAnchor);
 vi.stubGlobal('MouseEvent',FakeMouse);vi.stubGlobal('IntersectionObserver',IO);vi.stubGlobal('MutationObserver',MO);
 vi.stubGlobal('document',doc);vi.stubGlobal('window',{setTimeout,clearTimeout});vi.stubGlobal('fetch',fetch);
 const clean=attachCampaignObservation(root as unknown as ShadowRoot,signals);
 const visible=(target:FakeCard,ratio:number)=>intersections?.([{target,isIntersecting:ratio>0,intersectionRatio:ratio}]);
 visible(card,.6);vi.advanceTimersByTime(500);doc.visibilityState='hidden';docListeners.get('visibilitychange')!();
 vi.advanceTimersByTime(1000);expect(signals).not.toHaveBeenCalled();
 doc.visibilityState='visible';docListeners.get('visibilitychange')!();
 visible(card,.7);vi.advanceTimersByTime(1005);expect(signals).toHaveBeenCalledWith(id,'impression');
 const rerender=new FakeCard();current.push(rerender);mutate();visible(rerender,.9);vi.advanceTimersByTime(1005);
 expect(signals).toHaveBeenCalledTimes(1);
 listeners.get('click')!(new FakeMouse(link,false));expect(signals).toHaveBeenCalledTimes(1);
 listeners.get('click')!(new FakeMouse(link,true));expect(signals).toHaveBeenLastCalledWith(id,'click');
 listeners.get('auxclick')!(new FakeMouse(link,true,1));expect(signals).toHaveBeenCalledTimes(2);
 expect(fetch).not.toHaveBeenCalled();clean();expect(listeners.size).toBe(0);expect(docListeners.size).toBe(0);
});
