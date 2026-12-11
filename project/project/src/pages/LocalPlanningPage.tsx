import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { directoryCategories, isDirectoryCategory, publishedDirectoryMarket, type DirectoryCategory } from '../../shared/directoryPilot';
import PublicLayout from '../components/layout/PublicLayout';
import StoreContactModal from '../components/StoreContactModal';
import { useAuth } from '../contexts/AuthContextMultiRole';
import { usePublicStores } from '../hooks/usePublicStores';
import { useResolvedShoppingArea } from '../hooks/useResolvedShoppingArea';
import { withDirectoryLocation } from '../utils/directoryLocation';
import { currentReviewedTown } from '../components/daytonaMarket.js';
import { listingPhone, listingWebsite, readMapBusinesses, readTownDirectorySnapshot, type MapBusiness } from '../utils/openStreetMapDirectory';
import { readTownPowerhouseSpotlight } from '../utils/townPowerhouseSpotlight';
import { inferPlanning, listingSearch, matchVendor, normalizePlanning, planKind, planTemplates, vendorKind, vendorKinds,
  type PlanKind, type VendorKind } from '../utils/localPlanning';

type Listing = { id:string; name:string; info:string; path?:string; web?:string; phone?:string; owner?:string; group?:DirectoryCategory };
type Saved = {id:string;name:string;web?:string;phone?:string;path?:string};
type Plan = { title:string; date:string; checked:string[]; saved:Saved[] };
const button = 'inline-flex min-h-11 max-w-full items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-950';
const gold = button + ' border-amber-400 bg-amber-400';
const field = 'w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-950';
const validStore = (path?:string) => path && /^\/(?:store\/[\w-]+|local-business\/[\w-]+)$/.test(path) ? path : undefined;
const keyFor = (value:string) => normalizePlanning(value).replace(/\s+/g,'-');
const planKey=(market:string,kind:PlanKind)=>'beezio.local-planner.v1.'+market+'.'+kind;
function readPlan(key:string,kind:PlanKind):Plan {
  const fallback={title:planTemplates[kind].title,date:'',checked:[],saved:[]};
  try {
    const p=JSON.parse(localStorage.getItem(key) || 'null');
    if(!p || typeof p.title !== 'string' || typeof p.date !== 'string' || !Array.isArray(p.checked) || !Array.isArray(p.saved)) return fallback;
    return {title:p.title.slice(0,80),date:p.date.slice(0,10),checked:p.checked.filter((x:unknown)=>typeof x==='string').slice(0,30),saved:p.saved.flatMap((x:unknown)=>{
      if(typeof x==='string'&&x.length<120) return [{id:x,name:x.replace(/-/g,' ')}];
      if(!x||typeof x!=='object')return [];
      const b=x as Partial<Saved>;
      if(typeof b.id!=='string'||typeof b.name!=='string'||b.id.length>120||!b.name.trim())return [];
      return [{id:b.id,name:b.name.slice(0,120),web:listingWebsite(typeof b.web==='string'?b.web:undefined),phone:listingPhone(typeof b.phone==='string'?b.phone:undefined),path:validStore(typeof b.path==='string'?b.path:undefined)}];
    }).slice(0,35)};
  } catch { return fallback; }
}

export default function LocalPlanningPage() {
  const [params] = useSearchParams();
  const { user, profile }=useAuth();
  const {area}=useResolvedShoppingArea(params,user?profile:null);
  const market=publishedDirectoryMarket(area,'*');
  if(!area?.city || !market) return <PublicLayout contentClassName="max-w-4xl"><h1 className="text-3xl font-bold">Find &amp; plan locally</h1>
    <p className="my-4">Choose a town to find nearby businesses and start a plan.</p><Link className={gold} to="/home?changeLocation=1">Choose town or ZIP</Link></PublicLayout>;
  return <PlanningTown key={market} area={area} market={market} />;
}

function PlanningTown({area, market}:{area:{city:string;state:string;zip:string};market:string}) {
  const [params,setParams]=useSearchParams();
  const navigate=useNavigate();
  const {user}=useAuth();
  const {stores,loading:storesLoading,error:storesError}=usePublicStores();
  const [mapState,setMap]=useState<{key:string; rows:MapBusiness[]; claims:Map<string,string|null>; incomplete:boolean}>();
  const [contact,setContact]=useState<Listing>();
  const [unsaved,setUnsaved]=useState(false);
  const q=(params.get('q') || '').slice(0,100);
  const chosen=vendorKind(params.get('vendor'));
  const broadRaw=params.get('category') || '';
  const broad=isDirectoryCategory(broadRaw)?broadRaw:undefined;
  const routePlan=planKind(params.get('plan'));
  const inferred=inferPlanning(q);
  const kind=routePlan || inferred.plan;
  const primary=chosen || inferred.primary;
  const related:readonly VendorKind[]=kind ? planTemplates[kind].kinds.filter(v=>v!==primary) : inferred.related;
  const choices=primary?[primary,...related]:related;
  const [plans,setPlans]=useState<Partial<Record<PlanKind,Plan>>>({});
  const plan=kind ? plans[kind] || readPlan(planKey(market,kind),kind) : undefined;
  const [viewSaved, setViewSaved]=useState(false);
  const [limit,setLimit]=useState(24);
  const groups=Array.from(new Set<DirectoryCategory>(broad?[broad]:choices.length?choices.flatMap(v=>[...vendorKinds[v][1]]):Object.keys(directoryCategories) as DirectoryCategory[]));
  const groupKey=groups.slice().sort().join(',');
  useEffect(()=>{
    const base=import.meta.env.VITE_SUPABASE_URL;
    if(!base) {setMap({key:groupKey,rows:[],claims:new Map(),incomplete:true});return;}
    const controller=new AbortController();
    let active=true;
    const timer=window.setTimeout(()=>controller.abort(),14000);
    void (async()=>{
      const snapshot=await readTownDirectorySnapshot(base,market,controller.signal);
      const pages=(snapshot?.pages||[]).filter(p=>groupKey.split(',').includes(p.category)).sort((a,b)=>a.page-b.page);
      // Bound network concurrency; relevant service tags only, and newest snapshot first.
      const requested=pages.slice(0,56);
      const rows:MapBusiness[]=[];
      let incomplete=requested.length<pages.length;
      for(let i=0;i<requested.length;i+=5) {
        const done=await Promise.allSettled(requested.slice(i,i+5).map(p=>readMapBusinesses(p,controller.signal)));
        for(const batch of done) {if(batch.status==='fulfilled') rows.push(...batch.value);else incomplete=true;}
        if(controller.signal.aborted) break;
      }
      if(active) setMap({key:groupKey,rows,claims:readTownPowerhouseSpotlight(snapshot?.spotlight,market).claims,incomplete});
    })().catch(()=>{if(active)setMap({key:groupKey,rows:[],claims:new Map(),incomplete:true});}).finally(()=>window.clearTimeout(timer));
    return()=>{active=false;window.clearTimeout(timer);controller.abort();};
  },[market,groupKey]);

  const current=mapState?.key===groupKey?mapState:undefined;
  const owners:Listing[]=stores.filter(s=>normalizePlanning(s.directory?.city||'')===normalizePlanning(area.city) && s.directory?.state===area.state).map(s=>({
    id:keyFor(s.name), name:s.name, info:[s.directory?.category,s.description].filter(Boolean).join(' · ').slice(0,200),
    path:validStore(s.storePath),web:listingWebsite(s.directory?.website),phone:listingPhone(s.directory?.phone),
    owner:validStore(s.storePath)?.startsWith('/store/') && !s.directoryOnly && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s.businessOwnerId || '') ? s.businessOwnerId : undefined,
  }));
  const editorial:Listing[]=(currentReviewedTown(area.city,area.state)?.townBusinesses || []).map((b:{name:string;desc:string;url:string;tags?:string[]})=>({
    id:keyFor(b.name),name:b.name,info:[b.desc,...(b.tags || [])].join(' · ').slice(0,200),web:listingWebsite(b.url),
  }));
  const mapListings:Listing[]=(current?.rows || []).filter(b=>!b.address?.city || normalizePlanning(b.address.city)===normalizePlanning(area.city)).map(b=>({
    id:keyFor(b.name),name:b.name,info:[directoryCategories[b.category],b.address?.line1].filter(Boolean).join(' · '),
    path:validStore(current?.claims.get(b.id) || undefined), web:listingWebsite(b.website),phone:listingPhone(b.phone),group:b.category,
  }));
  const byId=new Map<string,Listing>();
  for(const b of [...mapListings,...editorial,...owners]){
    const prior=byId.get(b.id);
    byId.set(b.id,{...b,path:b.path||prior?.path,web:b.web||prior?.web,phone:b.phone||prior?.phone,group:b.group||prior?.group});
  }
  const all=[...byId.values()];
  const text=(b:Listing)=>[b.name,b.info,b.group&&directoryCategories[b.group]].filter(Boolean).join(' ');
  const broadMatches=(b:Listing)=>!broad || b.group===broad || (!b.group && ({
    restaurants:/\b(restaurant|restaurant[s]?|cafe|diner|food|catering|bakery|pub|pizzeria)\b/,
    retail:/\b(retail|shop|boutique|store|florist|jewelry|formalwear|bridal)\b/,
    services:/\b(services?|contractor|salon|photography|photographer|catering|alterations|tailor|landscaping|cleaning|plumber|electrician)\b/,
    automotive:/\b(automotive|auto repair|mechanic|collision|car detailing)\b/,
    vehicles:/\b(dealership[s]?|auto dealer|car dealer|car lot|auto sales)\b/,
    'real-estate':/\b(real estate|realty|realtors?|brokerage)\b/,
    'things-to-do':/\b(museum|attraction|theme park|theater|bowling|entertainment|gallery|recreation)\b/,
  } satisfies Record<DirectoryCategory,RegExp>)[broad].test(normalizePlanning(b.info.split(' · ')[0] || b.name)));
  const terms=normalizePlanning(q).split(' ').filter(Boolean);
  const normal=all.filter(b=>broadMatches(b)&&terms.every(word=>normalizePlanning(text(b)).includes(word)));
  const direct=primary?all.filter(b=>matchVendor(text(b),primary)&&broadMatches(b)):kind&&!q?[]:normal;
  const local=(path:string)=>withDirectoryLocation(path,area);
  const town=local('/home');
  const update=(f:(p:URLSearchParams)=>void)=>setParams(p=>{const next=new URLSearchParams(p);next.set('city',area.city);next.set('state',area.state);f(next);return next;});
  const resetView=()=>{setViewSaved(false);setLimit(24);};
  const choosePlan=(next:PlanKind)=>{resetView();update(p=>{p.set('plan',next);p.delete('q');p.delete('vendor');p.delete('category');});};
  const browsePlan=(next:PlanKind)=>{resetView();update(p=>p.set('plan',next));};
  const search=(event:FormEvent<HTMLFormElement>)=>{event.preventDefault();resetView();const v=String(new FormData(event.currentTarget).get('q')||'').trim().slice(0,100);const path=listingSearch(v);if(path){navigate(local(path));return;}update(p=>{v?p.set('q',v):p.delete('q');p.delete('vendor');p.delete('category');p.delete('plan');});};
  const changePlan=(p:Plan)=>{
    if(!kind)return;
    setPlans(prev=>({...prev,[kind]:p}));
    try{localStorage.setItem(planKey(market,kind),JSON.stringify(p));setUnsaved(false);}catch{setUnsaved(true);}
  };
  const saveRow=(b:Listing):Saved=>({id:b.id,name:b.name,web:b.web,phone:b.phone,path:b.path});
  const toggleSaved=(b:Listing)=>{
    const id=b.id;
    if(!plan) {browsePlan(kind || 'event');const p=readPlan(planKey(market,'event'),'event');const next={...p,saved:p.saved.some(row=>row.id===id)?p.saved:[...p.saved,saveRow(b)].slice(0,35)};
      setPlans(prev=>({...prev,event:next}));try{localStorage.setItem(planKey(market,'event'),JSON.stringify(next));setUnsaved(false);}catch{setUnsaved(true);}return;}
    changePlan({...plan,saved:plan.saved.some(row=>row.id===id)?plan.saved.filter(x=>x.id!==id):[...plan.saved,saveRow(b)].slice(0,35)});
  };
  const card=(b:Listing)=><li key={b.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
    <h3 className="break-words font-bold">{b.name}</h3><p className="my-1 break-words text-sm text-slate-700">{b.info}</p>
    <div className="mt-2 flex flex-wrap gap-2">
      {b.path && <Link className={button} to={b.path}>Beezio business page</Link>}
      {b.owner && b.owner!==user?.id && <button className={gold} onClick={()=>setContact(b)}>Message on Beezio</button>}
      {b.web&&<a className={button} href={b.web} rel="noreferrer">Business website</a>}
      {b.phone&&<a className={button} href={'tel:'+b.phone}>Call</a>}
      <button className={button} aria-pressed={Boolean(plan?.saved.some(saved=>saved.id===b.id))} onClick={()=>toggleSaved(b)}>{plan?.saved.some(saved=>saved.id===b.id)?'Remove from plan':'Save to plan'}</button>
    </div>
  </li>;
  const starterKinds=Object.entries(planTemplates) as [PlanKind,typeof planTemplates[PlanKind]][];
  return <PublicLayout contentClassName="max-w-6xl">
    <div className="space-y-5">
      <section className="rounded-2xl bg-amber-50 p-4 sm:p-6">
        <p className="bz-eyebrow">{area.city}, {area.state}</p><h1 className="text-3xl font-bold sm:text-4xl">Find &amp; plan locally</h1>
        <p className="my-2">Find one business or put together a whole event. Contact businesses directly; nothing is booked or paid here.</p>
        <div className="flex flex-wrap gap-2"><Link className={button} to={town}>Town home</Link><Link className={button} to={local('/real-estate')}>Homes &amp; land</Link><Link className={button} to={local('/vehicles')}>Cars &amp; dealerships</Link><Link className={button} to="/home?changeLocation=1">Change town</Link></div>
        <form role="search" key={q} className="mt-4" onSubmit={search}><label className="block font-semibold" htmlFor="local-plan-q">What are you looking for?</label>
          <div className="flex gap-2"><input id="local-plan-q" name="q" type="search" maxLength={100} className={field} defaultValue={q} placeholder="Prom dresses, wedding venues, or car repair" /><button className={gold}>Search</button></div>
        </form>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="font-semibold">Business category<select className={field} value={broad||''} onChange={e=>{const v=e.target.value;resetView();update(p=>{v?p.set('category',v):p.delete('category');p.delete('vendor');p.delete('q');p.delete('plan');});}}>
            <option value="">All categories</option>{Object.entries(directoryCategories).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          <label className="font-semibold">Specialty<select className={field} value={primary||''} onChange={e=>{const v=e.target.value;resetView();update(p=>{v?p.set('vendor',v):p.delete('vendor');p.delete('q');p.delete('category');if(kind)p.set('plan',kind);});}}>
            <option value="">Any specialty</option>{Object.entries(vendorKinds).map(([id,[label]])=><option key={id} value={id}>{label}</option>)}
          </select></label>
        </div>
      </section>
      <section aria-label="Start an event planner"><div className="flex flex-wrap gap-2">{starterKinds.map(([id,t])=><button key={id} className={kind===id?gold:button} aria-pressed={kind===id} onClick={()=>choosePlan(id)}>{t.title} planner</button>)}</div></section>
      {kind&&plan&&<details className="rounded-xl border bg-white p-4" open={viewSaved || undefined}>
        <summary className="cursor-pointer font-bold">Your {planTemplates[kind].title.toLowerCase()} plan · {plan.checked.length}/{planTemplates[kind].tasks.length} done · {plan.saved.length} saved</summary>
        <p className="my-2 text-sm text-slate-600">Saved on this browser only. Your plan is not shared with businesses.</p>
        {unsaved&&<p role="status">This browser didn’t save your changes for next time.</p>}
        <div className="grid gap-2 sm:grid-cols-2"><label>Plan name<input className={field} maxLength={80} value={plan.title} onChange={e=>changePlan({...plan,title:e.target.value})}/></label>
        <label>Event date<input className={field} type="date" value={plan.date} onChange={e=>changePlan({...plan,date:e.target.value})}/></label></div>
        <ul className="my-3 space-y-1">{planTemplates[kind].tasks.map(task=><li key={task}><label className="inline-flex min-h-9 items-center gap-2"><input type="checkbox" checked={plan.checked.includes(task)} onChange={e=>changePlan({...plan,checked:e.target.checked?[...plan.checked,task]:plan.checked.filter(x=>x!==task)})}/>{task}</label></li>)}</ul>
        <button className={button} aria-pressed={viewSaved} onClick={()=>setViewSaved(v=>!v)}>{viewSaved?'Show business results':'Show saved businesses'}</button>
      </details>}
      {related.length>0&&!viewSaved&&<section aria-label="Related business categories" className="space-y-2">
        <h2 className="text-xl font-bold">{primary?'You may also need':'Find businesses for your plan'}</h2>
        <div className="flex flex-wrap gap-2">{related.map(v=><button key={v} className={button} onClick={()=>{resetView();update(p=>{p.set('vendor',v);p.delete('category');p.delete('q');if(kind)p.set('plan',kind);});}}>{vendorKinds[v][0]}</button>)}</div>
      </section>}
      <section className="space-y-2" aria-label="Local business results">
        <h2 className="text-xl font-bold">{viewSaved?'Saved businesses':primary ? vendorKinds[primary][0]+' in '+area.city : broad?directoryCategories[broad]+' in '+area.city : q?'Matches for “'+q+'”':'Businesses in '+area.city}</h2>
        {!current&&<p role="status">Loading the local directory…</p>}
        {current?.incomplete&&<p className="text-sm text-slate-600">Some directory results may be unavailable. <Link className="underline" to={local('/stores?scope=local')}>Open the full directory</Link>.</p>}
        {storesError&&<p className="text-sm text-slate-600">Beezio storefronts couldn’t load; public directory results are shown when available.</p>}
        {viewSaved ? <><ul className="grid gap-3 sm:grid-cols-2">{plan?.saved.map(saved=>card(byId.get(saved.id)||{...saved,info:'Saved business. Check current details before contacting.'}))}</ul>{!plan?.saved.length&&<p>No businesses saved yet.</p>}</> : <>
        {primary === 'dresses' && <Link className={button} to={local('/marketplace?area=local&town_shop=1&q='+encodeURIComponent(q || 'formalwear'))}>Shop products on Beezio</Link>}
        {Boolean(direct.length)&&<ul className="grid gap-3 sm:grid-cols-2">{direct.slice(0,limit).map(card)}</ul>}
        {direct.length>limit&&<button className={button} onClick={()=>setLimit(n=>n+24)}>Show more businesses</button>}
        {!direct.length&&current&&!storesLoading&&<p className="text-slate-600">{kind&&!primary&&!q?'Choose a specialty above to find local businesses for your plan.':'No matching businesses found in the loaded listings. Try a related category or see the full directory.'}</p>}
        {related.some(v=>all.some(b=>!direct.some(d=>d.id===b.id)&&matchVendor(text(b),v)))&&<div className="mt-4 space-y-3"><h2 className="text-xl font-bold">Related local businesses</h2>
          {related.filter(v=>v!==primary).slice(0,8).map(v=>{const matches=all.filter(b=>!direct.some(d=>d.id===b.id)&&matchVendor(text(b),v)).slice(0,3);return matches.length?<div key={v}><h3 className="font-semibold">{vendorKinds[v][0]}</h3><ul className="grid gap-3 sm:grid-cols-2">{matches.map(card)}</ul></div>:null;})}
        </div>}
        </>}
        <p className="text-sm text-slate-600"><Link className="underline" to={local('/stores?scope=local')}>Full town directory</Link> · Directory data © <a className="underline" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></p>
      </section>
    </div>
    {contact?.owner&&<StoreContactModal key={contact.owner} isOpen ownerId={contact.owner} ownerType="seller" storeName={contact.name} onClose={()=>setContact(undefined)}/>}
  </PublicLayout>;
}
