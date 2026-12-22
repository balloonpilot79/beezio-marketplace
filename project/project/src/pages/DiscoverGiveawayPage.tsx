import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import {businessGiveawayClaimOpen} from '../../shared/businessGiveawayClaim';
import {lazy,Suspense,useEffect,useState,useRef} from 'react';
import {useLocation} from 'react-router-dom';
import {Gift} from 'lucide-react';
import {townDirectoryIdentity} from '../utils/townPowerhouseSpotlight';
import {giveawayLink} from '../components/TownGiveawayBanner';
import '../components/giveawayDiscovery.css';
const TownDirectoryPage=lazy(()=>import('./TownDirectoryPage'));
const HomePageBZO=lazy(()=>import('./HomePageBZO'));
import {supabase} from '../lib/supabase';
import GiveawayEntryPanel from '../components/GiveawayEntryPanel';
import {giveawayHint,hasGiveawayHint,requestGiveaway} from '../utils/giveawayEntry';
import landingPages from '../../shared/publicLandingPages.json';
import {DEFAULT_PUBLIC_SHARE_IMAGE,SEARCH_ORIGIN} from '../../shared/searchMetadata';
export const giveawayCall=async(body?:Record<string,unknown>)=>{const {data}=await supabase.auth.getSession();return requestGiveaway(body,data.session?.access_token,giveawayHint(location.search));};
export function giveawayTown(market:string|null){
 const match=market?.match(/^([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z]{2})$/);
 if(!match)return undefined;
 const town=townDirectoryIdentity(match[2],match[1]);
 return town ? {city:town.city,state:town.state,zip:''} : undefined;
}
export default function DiscoverGiveawayPage(){
 const route=useLocation(), query=new URLSearchParams(route.search);
 const hint=giveawayHint(route.search),targetRequested=hasGiveawayHint(hint);
 const [entryVisible,setEntryVisible]=useState(targetRequested||route.hash==='#giveaway-entry'||route.hash==='#giveaway-rules');
 const entryRef=useRef<HTMLElement>(null);
 const [data,setData]=useState<any>(null),[message,setMessage]=useState('');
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
 useEffect(()=>{let active=true;setData(null);setMessage('');giveawayCall().then(d=>{if(active)setData(d)}).catch(e=>{if(active)setMessage(e.message)});return()=>{active=false};},[route.search]);
 useEffect(()=>{if(targetRequested||route.hash==='#giveaway-entry'||route.hash==='#giveaway-rules')setEntryVisible(true)},[targetRequested,route.hash,route.search]);
 useEffect(()=>{if(entryVisible&&(targetRequested||route.hash==='#giveaway-entry'||route.hash==='#giveaway-rules'))requestAnimationFrame(()=>entryRef.current?.scrollIntoView({block:'start'}))},[entryVisible,route.hash,route.search,targetRequested]);
 const town=giveawayTown(data?.selected?.market||query.get('market'));
 const townPath=town ? '/directory/'+town.state.toLowerCase()+'/'+town.city.toLowerCase().replace(/[^a-z0-9]+/g,'-') : '/home?changeLocation=1';
 const browsePath=town?townPath+'?view=directory#businesses':'/stores';
 const openEntry=()=>{setEntryVisible(true);requestAnimationFrame(()=>entryRef.current?.scrollIntoView({block:'start',behavior:'smooth'}));};
 if(!NATIONAL_GIVEAWAY_PUBLIC_ACTIVE)return <main className="mx-auto max-w-3xl p-6 space-y-4">
  <h1 className="text-2xl font-bold">Discover Beezio Local — giveaway closed</h1>
  <p>The nationwide giveaway is no longer accepting entries. Previously recorded entries are preserved.</p>
  <p>For questions about this giveaway, contact <a className="underline" href="mailto:support@beezio.co">support@beezio.co</a>.</p>
  <section id="giveaway-entry"><h2 id="giveaway-rules" className="font-bold">Original official rules</h2>
   {data?.campaign?.rules?<div className="whitespace-pre-wrap">{data.campaign.rules}</div>:<p role="status">{message||'Loading the original rules…'}</p>}
  </section><a className="underline" href="/home">Return to Beezio</a>
 </main>;
 return <div className="giveaway-discovery">
  <header className="giveaway-discovery-hero"><div className="giveaway-discovery-hero-inner">
   <span className="giveaway-discovery-mark"><Gift size={37} aria-hidden="true"/></span>
   <div className="giveaway-discovery-copy">
    <h1>Discover Beezio Local</h1>
    {data?.open?<p><strong>Win one $25 gift card of your choice!</strong> One winner nationwide. No purchase, sharing or following required.</p>:<p>Discover local businesses and see current giveaways.</p>}
    <p>Explore {town?town.city:'your town'}, find a business you love and use its Beezio link for an optional free entry. Stay tuned for more giveaways!</p>
   </div>
   <div className="giveaway-discovery-actions">
    <a href="#explore-beezio" className="giveaway-discovery-action">Explore Beezio</a>
    <a href={browsePath} className="giveaway-discovery-action giveaway-discovery-secondary">{town?'Browse '+town.city+' businesses':'Browse local businesses'}</a>
    <button onClick={openEntry} type="button" className="giveaway-discovery-action giveaway-discovery-secondary">{data?.open?'Enter free':'Entry & rules'}</button>
   </div>
  </div></header>
  {entryVisible&&<section id="giveaway-entry" aria-label="Free giveaway entry" ref={entryRef} className="giveaway-discovery-entry">
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold">Free giveaway entry</h2><a href="#explore-beezio">Back to exploring Beezio ↓</a><button className="giveaway-discovery-action giveaway-discovery-secondary" type="button" onClick={()=>setEntryVisible(false)}>Hide entry form</button></div>
   {data&&<GiveawayEntryPanel key={route.search} initialData={data} hint={hint} signInNext={route.pathname+route.search+'#giveaway-entry'}/>}
   <p role="status">{message}</p>
  </section>}
  {!entryVisible&&message&&<p role="status" className="p-3">{message}</p>}
  <section id="explore-beezio" aria-label="Explore real businesses and deals on Beezio">
   <Suspense fallback={<p className="p-4" role="status">Loading local highlights…</p>}>
    {town?<TownDirectoryPage key={town.state+':'+town.city} homeLocation={town} giveawayEmbed/>:<HomePageBZO giveawayEmbed/>}
   </Suspense>
  </section>
  <aside className="giveaway-discovery-footer" aria-label="Sponsor a local giveaway">
   <div><a href="/giveaways/local">Browse local business giveaways</a><h2>Run a free giveaway for your business</h2>{businessGiveawayClaimOpen() ? <><p>Open to every business in every town: provide a gift card of $25 or more and Beezio waives the advertising fee. Claim by January 31, 2027 (Central time). Your giveaway can end later.</p>
   <p><a href={'/signup?'+new URLSearchParams({intent:'community',...(town?{city:town.city,state:town.state}:{})})}>Create a free business account</a> · <a href="/business/community#business-giveaway">Already have an account? Claim a spot</a></p></> : <p>The free claim window closed January 31. Approved giveaways can continue past that date.</p>}</div>
   <a href={giveawayLink(town,route.search,true)} onClick={e=>{e.preventDefault();openEntry()}}>Entry & official rules ↑</a>
  </aside>
 </div>;
}
