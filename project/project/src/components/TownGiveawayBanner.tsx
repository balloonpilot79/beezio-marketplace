import { NATIONAL_GIVEAWAY_PUBLIC_ACTIVE } from '../../shared/nationalGiveaway';
import {useLocalBusinessShare,type LocalBusinessShareTarget} from './LocalBusinessShare';
import { Gift } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import {useRef,useState} from 'react';
import {readMapBusinesses,readMapPages,type MapBusiness,type MapPage} from '../utils/openStreetMapDirectory';
import type {PublicStore} from '../hooks/usePublicStores';
import type { DirectoryLocation } from '../utils/directoryLocation';
import './giveawayDiscovery.css';

export function giveawayMarket(area?: DirectoryLocation | null) {
  if (!area?.city || !/^[A-Z]{2}$/.test(area.state)) return '';
  const city = area.city.normalize('NFKD').replace(/\p{M}|['’]/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  return city ? city+'-'+area.state.toLowerCase() : '';
}
export function giveawayLink(area?: DirectoryLocation | null, search='', entry=false) {
  const params=new URLSearchParams(), incoming=new URLSearchParams(search);
  const market=giveawayMarket(area);
  if(market) params.set('market',market);
  for(const key of ['ref','ambassador','recruit','influencer','ic']) {
    const value=incoming.get(key);
    if(value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) params.set(key,value);
  }
  return '/giveaways'+(params.size?'?'+params:'')+(entry?'#giveaway-entry':'');
}

type RandomBusiness = LocalBusinessShareTarget & ({listing:string;category:string;page:string}|{store:string});
type RandomBusinessDeps = {readPages:(market:string,signal:AbortSignal)=>Promise<MapPage[]|undefined>;readBusinesses:(page:MapPage,signal:AbortSignal)=>Promise<MapBusiness[]>;readStores:(signal:AbortSignal)=>Promise<PublicStore[]>;random:()=>number};
const defaults:RandomBusinessDeps={
 readPages:(market,signal)=>import.meta.env.VITE_SUPABASE_URL?readMapPages(import.meta.env.VITE_SUPABASE_URL,market,signal):Promise.resolve(undefined),
 readBusinesses:readMapBusinesses,
 readStores:async signal=>{const r=await fetch('/.netlify/functions/public-stores',{signal});if(!r.ok)throw Error('Stores unavailable');const d=await r.json();return Array.isArray(d.stores)?d.stores:[]},
 random:Math.random,
};
export async function pickRandomTownBusiness(area:DirectoryLocation,signal:AbortSignal,deps=defaults):Promise<RandomBusiness|undefined>{
 const market=giveawayMarket(area);if(!market)return;
 const [pages,stores]=await Promise.all([deps.readPages(market,signal).catch(()=>undefined),deps.readStores(signal).catch(()=>[])]);
 if(signal.aborted)return;
 const pool:RandomBusiness[]=stores.filter(s=>s.businessOwnerId&&s.name?.trim()&&/^[a-z0-9][a-z0-9-]{0,100}$/.test(s.slug)&&s.storePath==='/store/'+encodeURIComponent(s.slug)&&s.directory&&giveawayMarket({city:s.directory.city,state:s.directory.state,zip:''})===market).map(s=>({store:s.slug,title:s.name,url:'https://beezio.co'+s.storePath,market,photo:s.cover||s.image||undefined}));
 const remaining=[...(pages||[])];
 // Bounded on-demand static reads, not a full town scan or a paid API.
 for(let attempt=0;attempt<3&&remaining.length&&!signal.aborted;attempt++){
  const [page]=remaining.splice(Math.floor(deps.random()*remaining.length),1);
  const rows=await deps.readBusinesses(page,signal).catch(()=>[]);
  for(const row of rows)if(row.name.trim()&&/^(node|way|relation)-\d{1,20}$/.test(row.id))pool.push({listing:row.id,category:row.category,page:String(row.page),title:row.name,url:'https://beezio.co/directory/'+market.slice(-2)+'/'+market.slice(0,-3)+'/'+row.id+'?'+new URLSearchParams({category:row.category,page:String(row.page)}),market});
  if(rows.length)break;
 }
 return signal.aborted||!pool.length?undefined:pool[Math.floor(deps.random()*pool.length)];
}
export function randomBusinessLink(area:DirectoryLocation,search:string,target:RandomBusiness){
 const url=new URL(giveawayLink(area,search,true),'https://beezio.co');
 for(const key of ['store','listing','category','page'] as const){const value=target[key];if(value)url.searchParams.set(key,value)}
 return url.pathname+url.search+url.hash;
}
export default function TownGiveawayBanner({area}: {area?:DirectoryLocation|null}) {
 const {search}=useLocation(),navigate=useNavigate();
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const click=useRef(false),flow=useLocalBusinessShare();
 const pick=async()=>{
  if(!area?.city){navigate('/home?changeLocation=1');return}
  if(click.current)return;click.current=true;setBusy(true);setMessage('');
  try{
   const target=await pickRandomTownBusiness(area,AbortSignal.timeout(12000));
   if(target)await flow.open(target);
   else setMessage('No local business could be prepared right now. You can browse businesses or enter free.');
  }catch{setMessage('Could not pick a business. Try again or enter free.')}finally{click.current=false;setBusy(false)}
 };
 if(!NATIONAL_GIVEAWAY_PUBLIC_ACTIVE)return null;
 return <section className="town-giveaway-banner" aria-label="Beezio local giveaways">
    <span className="town-giveaway-icon"><Gift size={23} aria-hidden="true"/></span>
    <div><strong>Discover Beezio Local Giveaways</strong><p>Copy a local business link on Beezio or enter free without sharing for a chance to win a gift card. No purchase or sharing required. Posting elsewhere never earns a ticket. <a className="town-giveaway-rules-link" href="#giveaway-free-entry-footer" onClick={e=>{const footer=document.getElementById('giveaway-free-entry-footer');if(footer){e.preventDefault();footer.scrollIntoView({block:'center'});footer.querySelector('a')?.focus({preventScroll:true})}}}>Official rules</a>.</p></div>
    <div className="town-giveaway-choices"><button className="town-giveaway-button" type="button" onClick={()=>void pick()} disabled={busy}><Gift size={18} aria-hidden="true"/>{busy?'Choosing a business…':'Share a local business'}</button>
    </div>
    {message&&<p role="status">{message}</p>}{flow.done&&<p role="status">{flow.status} <a href={giveawayLink(area,search,true)}>Giveaway entry &amp; rules</a></p>}{flow.panel}
 </section>;
}
