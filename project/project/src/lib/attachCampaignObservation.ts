import {CampaignPageObservation, validCampaignId, type CampaignSignal} from '../../shared/campaignObservation';

const selector='article[data-campaign-id]';
type CardState={ratio:number; timer?:number};
// Test/review-only integration adapter. Caller supplies a sink; this module has
// no HTTP transport, no storage, no cookies, no visitor tracking or polling.
export function attachCampaignObservation(root:ShadowRoot, onSignal:(id:string,event:CampaignSignal)=>void) {
  if(typeof IntersectionObserver==='undefined'||typeof MutationObserver==='undefined')return ()=>{};
  const page=new CampaignPageObservation(),cards=new Map<Element,CardState>();
  const emit=(id:string,signal:CampaignSignal|undefined)=>{
    if(signal)try{onSignal(id,signal);}catch{/* Measurement cannot impede shoppers. */}
  };
  const stop=(card:Element,state:CardState)=>{
    if(state.timer!==undefined)window.clearTimeout(state.timer);
    state.timer=undefined; page.remove(card);
  };
  const read=(card:Element,state:CardState)=>{
    const id=card.getAttribute('data-campaign-id');
    const image=card.querySelector('figure img');
    if(!validCampaignId(id))return undefined;
    const signal=page.sample({id,element:card,now:performance.now(),ratio:state.ratio,
      foreground:document.visibilityState==='visible',
      imageLoaded:image instanceof HTMLImageElement&&image.complete&&image.naturalWidth>0,
      connected:card.isConnected&&root.contains(card)});
    emit(id,signal);
  };
  const qualify=(card:Element,state:CardState)=>{
    const image=card.querySelector('figure img');
    if(state.ratio<0.5||document.visibilityState!=='visible'||!card.isConnected||!root.contains(card)||
      !(image instanceof HTMLImageElement)||!image.complete||image.naturalWidth===0){
      stop(card,state);return;
    }
    if(state.timer!==undefined)return;
    read(card,state);
    state.timer=window.setTimeout(()=>{state.timer=undefined;read(card,state);},1005);
  };
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const current=cards.get(entry.target);
      if(!current)continue;
      current.ratio=entry.isIntersecting?entry.intersectionRatio:0;
      qualify(entry.target,current);
    }
  },{threshold:[0.5]});
  const rescan=()=>{
    for(const [card,state] of cards)if(!root.contains(card)||!card.matches(selector)){
      stop(card,state);observer.unobserve(card);cards.delete(card);
    }
    for(const card of root.querySelectorAll(selector)){
      if(cards.has(card))continue;
      cards.set(card,{ratio:0});observer.observe(card);
    }
  };
  const changes=new MutationObserver(rescan);
  changes.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-campaign-id']});
  const imageChanged=(event:Event)=>{
    const card=event.target instanceof HTMLImageElement?event.target.closest(selector):null;
    const state=card?cards.get(card):undefined;
    if(card&&state)qualify(card,state);
  };
  const visibility=()=>{
    page.hide();
    for(const [card,state] of cards){
      stop(card,state);state.ratio=0;
      observer.unobserve(card);observer.observe(card);
    }
  };
  const click=(event:Event)=>{
    if(!(event instanceof MouseEvent)||!event.isTrusted||(event.button!==0&&event.button!==1))return;
    const element=event.target instanceof Element?event.target:null;
    const action=element?.closest('a[data-campaign-action]');
    const card=action?.closest(selector);
    const id=card?.getAttribute('data-campaign-id');
    if(!(action instanceof HTMLAnchorElement)||!card||!root.contains(card)||!validCampaignId(id))return;
    // The URL (including any referral query) never leaves this function.
    emit(id,page.click(id,action.href,true,true));
  };
  root.addEventListener('load',imageChanged,true);root.addEventListener('error',imageChanged,true);
  root.addEventListener('click',click,true);root.addEventListener('auxclick',click,true);
  document.addEventListener('visibilitychange',visibility);rescan();
  return ()=>{
    observer.disconnect();changes.disconnect();
    for(const [card,state] of cards)stop(card,state);cards.clear();
    root.removeEventListener('load',imageChanged,true);root.removeEventListener('error',imageChanged,true);
    root.removeEventListener('click',click,true);root.removeEventListener('auxclick',click,true);
    document.removeEventListener('visibilitychange',visibility);
  };
}
