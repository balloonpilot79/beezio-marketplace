import {lazy,Suspense,useEffect,useState,useRef} from 'react';
import {useLocation} from 'react-router-dom';
import {Gift} from 'lucide-react';
import {townDirectoryIdentity} from '../utils/townPowerhouseSpotlight';
import {giveawayLink} from '../components/TownGiveawayBanner';
import '../components/giveawayDiscovery.css';
const TownDirectoryPage=lazy(()=>import('./TownDirectoryPage'));
const HomePageBZO=lazy(()=>import('./HomePageBZO'));
import {supabase} from '../lib/supabase';
import {nextGiveawayShareCaption} from '../utils/giveawayShareCaption';
import landingPages from '../../shared/publicLandingPages.json';
import {DEFAULT_PUBLIC_SHARE_IMAGE,SEARCH_ORIGIN} from '../../shared/searchMetadata';
type Target={id:string;title:string;url:string;market?:string};
declare global {interface Window {turnstile?:{render:(el:HTMLElement,options:Record<string,unknown>)=>string;reset:(id:string)=>void;remove:(id:string)=>void}}}
const ep='/.netlify/functions/discover-giveaway';
const targetHint=()=>Object.fromEntries(new URLSearchParams(location.search));
export const giveawayCall=async(body?:Record<string,unknown>)=>{const {data}=await supabase.auth.getSession();const r=await fetch(body?ep:ep+location.search,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(data.session?{Authorization:'Bearer '+data.session.access_token}:{})},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Giveaway unavailable');return d};
export function giveawayTown(market:string|null){
 const match=market?.match(/^([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z]{2})$/);
 if(!match)return undefined;
 const town=townDirectoryIdentity(match[2],match[1]);
 return town ? {city:town.city,state:town.state,zip:''} : undefined;
}
export default function DiscoverGiveawayPage(){
 const route=useLocation(), query=new URLSearchParams(route.search);
 const targetRequested=Boolean(query.get('listing')||query.get('store'));
 const [entryVisible,setEntryVisible]=useState(targetRequested||route.hash==='#giveaway-entry'||route.hash==='#giveaway-rules');
 const entryRef=useRef<HTMLElement>(null);
 const [data,setData]=useState<any>(null),[message,setMessage]=useState(''),[name,setName]=useState(''),[eligible,setEligible]=useState(false),[accepted,setAccepted]=useState(false),[source,setSource]=useState('free_entry'),[target,setTarget]=useState(''),[proof,setProof]=useState(''),[permit,setPermit]=useState(''),[count,setCount]=useState<number|null>(null),[previouslyAccepted,setPreviouslyAccepted]=useState(false);
 const challenge=useRef<HTMLDivElement>(null),widget=useRef<string|null>(null);
 useEffect(()=>{
  const previousTitle=document.title, page=landingPages['/giveaways'], canonical=SEARCH_ORIGIN+'/giveaways';
  document.title=page.title;
  const restorers:(()=>void)[]=[];
  const setTag=(kind:'meta'|'link',selector:string,attrs:Record<string,string>)=>{
   const old=document.head.querySelector(selector);
   const tag=old||document.createElement(kind);
   const previous=Object.fromEntries(Object.keys(attrs).map(key=>[key,tag.getAttribute(key)]));
   Object.entries(attrs).forEach(([key,value])=>tag.setAttribute(key,value));
   if(!old)document.head.append(tag);
   restorers.push(()=>{if(!old){tag.remove();return}Object.entries(previous).forEach(([key,value])=>value===null?tag.removeAttribute(key):tag.setAttribute(key,value))});
  };
  setTag('meta','meta[name="description"]',{name:'description',content:page.description});
  setTag('link','link[rel="canonical"]',{rel:'canonical',href:canonical});
  for(const [key,value] of Object.entries({'og:type':'website','og:site_name':'Beezio','og:title':page.title,'og:description':page.description,'og:url':canonical,'og:image':DEFAULT_PUBLIC_SHARE_IMAGE,'og:image:alt':'Beezio'}))setTag('meta','meta[property="'+key+'"]',{property:key,content:value});
  for(const [key,value] of Object.entries({'twitter:card':'summary_large_image','twitter:title':page.title,'twitter:description':page.description,'twitter:image':DEFAULT_PUBLIC_SHARE_IMAGE,'twitter:image:alt':'Beezio'}))setTag('meta','meta[name="'+key+'"]',{name:key,content:value});
  return ()=>{document.title=previousTitle;restorers.reverse().forEach(restore=>restore())};
 },[]);
 useEffect(()=>{let active=true;setData(null);setSource('free_entry');setTarget('');setPermit('');setProof('');setMessage('');giveawayCall().then(d=>{if(!active)return;setData(d);if(d.selected){setSource('share');setTarget(d.selected.id)}}).catch(e=>{if(active)setMessage(e.message)});return()=>{active=false};},[route.search]);
 useEffect(()=>{if(targetRequested||route.hash==='#giveaway-entry'||route.hash==='#giveaway-rules')setEntryVisible(true)},[targetRequested,route.hash,route.search]);
 useEffect(()=>{if(entryVisible&&(targetRequested||route.hash==='#giveaway-entry'||route.hash==='#giveaway-rules'))requestAnimationFrame(()=>entryRef.current?.scrollIntoView({block:'start'}))},[entryVisible,route.hash,route.search,targetRequested]);
 useEffect(()=>{if(!entryVisible||!data?.siteKey||!challenge.current)return;let gone=false;const mount=()=>{if(gone||!challenge.current||!window.turnstile)return;widget.current=window.turnstile.render(challenge.current,{sitekey:data.siteKey,action:'giveaway_entry',callback:setProof,'expired-callback':()=>setProof(''),'error-callback':()=>setProof('')});};if(window.turnstile)mount();else{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;s.onload=mount;document.head.append(s);}return()=>{gone=true;if(widget.current)window.turnstile?.remove(widget.current);widget.current=null}},[data?.siteKey,entryVisible]);
 const refresh=async()=>{try{const mine=await giveawayCall({action:'mine'});setCount(mine.count);setPreviouslyAccepted(mine.accepted===true);}catch{setPreviouslyAccepted(false)}};
 useEffect(()=>{if(entryVisible)void refresh()},[entryVisible,route.search]);
 const accept=async()=>{try{await giveawayCall({action:'accept',name,eligible,acceptRules:accepted,rules:data.campaign.rules});setPreviouslyAccepted(true);setMessage('Rules accepted. Choose your entry method.');refresh()}catch(e){setMessage((e as Error).message)}};
 const prepare=async()=>{try{const r=await giveawayCall({action:'prepare',eventId:crypto.randomUUID(),source,target:source==='share'?target:'',challenge:proof,targetHint:targetHint()});if(r.selected)setData((old:any)=>({...old,targets:[r.selected]}));setPermit(r.permit);setMessage('Complete your selected free action.')}catch(e){setMessage((e as Error).message)}finally{setProof('');if(widget.current)window.turnstile?.reset(widget.current)}};
 const cancel=async()=>{if(permit)await giveawayCall({action:'cancel',permit}).catch(()=>{});setPermit('')};
 const finish=async()=>{let completion='free_entry';try{if(source==='share'){const t=(data.targets as Target[]).find(x=>x.id===target);if(!t)throw Error('Choose a real business');let storage:Storage|undefined;try{storage=window.sessionStorage}catch{}const caption=nextGiveawayShareCaption(t.title,storage);if(navigator.share){await navigator.share({title:t.title,text:caption,url:t.url});completion='native_share'}else{await navigator.clipboard.writeText(caption+'\n'+t.url);completion='copy_link'}}await giveawayCall({action:'complete',permit,completion});setMessage('One ticket recorded. Sharing is optional.');await refresh()}catch(e){await cancel();setMessage((e as Error).message)}finally{setPermit('')}};
 const fmt=(value:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeStyle:'short',timeZone:'America/Chicago'}).format(new Date(value));
 const town=giveawayTown(data?.selected?.market||query.get('market'));
 const townPath=town ? '/directory/'+town.state.toLowerCase()+'/'+town.city.toLowerCase().replace(/[^a-z0-9]+/g,'-') : '/home?changeLocation=1';
 const browsePath=town?townPath+'?view=directory#businesses':'/stores';
 const openEntry=()=>{setEntryVisible(true);requestAnimationFrame(()=>entryRef.current?.scrollIntoView({block:'start',behavior:'smooth'}));};
 return <div className="giveaway-discovery">
  <header className="giveaway-discovery-hero"><div className="giveaway-discovery-hero-inner">
   <span className="giveaway-discovery-mark"><Gift size={37} aria-hidden="true"/></span>
   <div className="giveaway-discovery-copy">
    <h1>Discover Beezio Local</h1>
    {data?.open?<p><strong>Win one $25 gift card of your choice!</strong> One winner nationwide. No purchase, sharing or following required.</p>:<p>Discover local businesses and see current giveaways.</p>}
    <p>Explore {town?town.city:'your town'}, find a business you love and share it for a chance to win a gift card. Stay tuned for more giveaways!</p>
   </div>
   <div className="giveaway-discovery-actions">
    <a href="#explore-beezio" className="giveaway-discovery-action">Explore Beezio</a>
    <a href={browsePath} className="giveaway-discovery-action giveaway-discovery-secondary">{town?'Browse '+town.city+' businesses':'Browse local businesses'}</a>
    <button onClick={openEntry} type="button" className="giveaway-discovery-action giveaway-discovery-secondary">{data?.open?'Enter free':'Entry & rules'}</button>
   </div>
  </div></header>
  {entryVisible&&<section id="giveaway-entry" aria-label="Free giveaway entry" ref={entryRef} className="giveaway-discovery-entry">
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Free giveaway entry</h2><a href="#explore-beezio">Back to exploring Beezio ↓</a>{!permit&&<button className="giveaway-discovery-action giveaway-discovery-secondary" type="button" onClick={()=>{setEntryVisible(false);setProof('');}}>Hide entry form</button>}</div>
   {data&&<>
    <p>{data.open?'Open for entry':'Entries are not open.'}</p>
    {data.selected&&<div className="rounded-lg border border-slate-200 bg-blue-50 p-3"><strong>Discover {data.selected.title}</strong> · <a href={data.selected.url}>Visit local business</a><p className="mt-2 text-sm">Verify your free entry below, then share the business to record your eligible ticket. You can also enter without sharing.</p></div>}
    {data.campaign.starts_at&&<p>{fmt(data.campaign.starts_at)} CT – {fmt(data.campaign.ends_at)} CT<br/>{data.campaign.starts_at} UTC – {data.campaign.ends_at} UTC</p>}
    {data.campaign.rules&&<details id="giveaway-rules" open={route.hash==='#giveaway-rules'||undefined}><summary>Official rules</summary><p className="whitespace-pre-wrap">{data.campaign.rules}</p></details>}
    {data.open&&<section className="space-y-4">
     {!previouslyAccepted&&<><a href={"/auth/login?"+new URLSearchParams({audience:"buyer",next:route.pathname+route.search+'#giveaway-entry'})}>Sign in or use your verified Beezio account</a>
     <label className="block">Name <input value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
     <label className="block"><input type="checkbox" checked={eligible} onChange={e=>setEligible(e.target.checked)}/> I meet the rules' eligibility terms.</label>
     <label className="block"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> I accept the current official rules.</label>
     <button onClick={accept}>Accept rules</button></>}{previouslyAccepted&&<p>Eligibility already verified for this giveaway.</p>}
     <label className="block">Entry method <select disabled={!!permit} value={source} onChange={e=>setSource(e.target.value)}><option value="free_entry">Free entry without sharing</option><option value="share" disabled={!data.targets.length}>Optional share from Beezio</option></select></label>
     {source==='share'&&<select disabled={!!permit} value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose a business</option>{(data.targets as Target[]).map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select>}
     {!data.targets.length&&<p>To share a local business, <a href={browsePath}>browse Beezio businesses</a> and choose the gift card giveaway share button on a business card. Free entry is always available.</p>}
     <div ref={challenge}/><button disabled={!proof||!!permit} onClick={prepare}>{source==='share'?'Prepare share':'Prepare free entry'}</button> {permit&&<><button onClick={finish}>{source==='share'?'Share & Enter · record one ticket':'Confirm free entry'}</button> <button onClick={cancel}>Cancel</button></>}{count!==null&&<p>Your tickets: {count}</p>}
    </section>}
   </>}<p role="status">{message}</p>
  </section>}
  {!entryVisible&&message&&<p role="status" className="p-3">{message}</p>}
  <section id="explore-beezio" aria-label="Explore real businesses and deals on Beezio">
   <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    {town?<TownDirectoryPage key={town.state+':'+town.city} homeLocation={town} giveawayEmbed/>:<HomePageBZO giveawayEmbed/>}
   </Suspense>
  </section>
  <aside className="giveaway-discovery-footer" aria-label="Sponsor a local giveaway">
   <div><h2>Promote your local business with a giveaway</h2><p>First sponsored giveaway in each of the first 20 towns: Beezio advertising fee waived. You provide the prize. No premium placement or guaranteed traffic included.</p>
   <p>Sign in to your business dashboard for pricing and sponsorship details. <a href="mailto:support@beezio.co?subject=Local%20business%20giveaway">Contact Beezio</a> · <a href="/business/promotions">Business promotions dashboard</a></p></div>
   <a href={giveawayLink(town,route.search,true)} onClick={e=>{e.preventDefault();openEntry()}}>Entry & official rules ↑</a>
  </aside>
 </div>;
}
