import { useEffect, useState } from 'react';
import { Film, Fuel, Pizza, ShoppingCart, Trees } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { currentSavings, townSavings, type SavingsEntry } from '../../shared/savingsCatalog';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import './townSavings.css';

export function OfficialOfferQR({url, label, visible=false}: {url:string;label:string;visible?:boolean}) {
  return <details className="town-savings-qr" open={visible || undefined}><summary>Scan official link</summary>
    <div className="town-savings-qr-code"><QRCodeSVG value={url} size={132} level="M" marginSize={4} title={label}/></div>
    <small>Opens the merchant or price finder. Not a checkout barcode.</small>
  </details>;
}

// A single set of optimized, unbranded category illustrations is shared across
// every town. These are not photos of the named merchant or its actual offer.
const savingsArt = {
  Fuel: { image:'fuel', Icon:Fuel },
  Food: { image:'food', Icon:Pizza },
  Shopping: { image:'shopping', Icon:ShoppingCart },
  Entertainment: { image:'entertainment', Icon:Film },
  'Things to do': { image:'outdoors', Icon:Trees },
} satisfies Record<SavingsEntry['category'], { image:string; Icon:typeof Fuel }>;

function SavingsCardVisual({category}: {category:SavingsEntry['category']}) {
  const {image, Icon}=savingsArt[category];
  return <figure className="town-savings-visual" data-savings-category={image}>
    <div className="town-savings-visual-fallback" aria-hidden="true"><Icon size={38} strokeWidth={1.7}/></div>
    <img src={'/deal-art/shared-savings-v1/'+image+'.webp'} alt="" width="540" height={image==='outdoors'?338:540} loading="lazy" decoding="async" onError={event=>{event.currentTarget.hidden=true;}}/>
    <figcaption>Category illustration</figcaption>
  </figure>;
}

function SavingsCard({entry}: {entry:SavingsEntry}) {
  return <article className="town-savings-card">
    <SavingsCardVisual category={entry.category}/>
    <div className="town-savings-card-heading"><span>{entry.category}</span><span>{entry.states ? 'Regional' : 'Nationwide'} · {entry.kind === 'finder' ? 'Finder' : 'Offer'}</span></div>
    <strong>{entry.merchant}</strong><h3>{entry.title}</h3><p>{entry.terms}</p>
    <a className="town-savings-primary" href={entry.url} target="_blank" rel="noopener noreferrer">{entry.kind==='finder' ? 'Check current savings' : 'View official offer'} ↗</a>
    {entry.secondary && <div className="town-savings-secondary">{entry.secondary.map(link=><a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">{link.label} ↗</a>)}</div>}
    <OfficialOfferQR url={entry.url} label={'Open '+entry.merchant+' official link'} visible/>
  </article>;
}

export default function TownSavingsFallback({area, target, localCount=0, all=false, brands}: {area?:DirectoryLocation|null;target?:Element|null;localCount?:number;all?:boolean;brands?:string[]}) {
  const [count,setCount]=useState(localCount);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{if(typeof window==='undefined') return; const timer=window.setInterval(()=>setNow(Date.now()),60_000);return ()=>window.clearInterval(timer)},[]);
  useEffect(()=>{
    if (!target) {setCount(localCount);return;}
    const update=()=>setCount(Number(target.getAttribute('data-local-count') || '0'));
    update();
    const observer=new MutationObserver(update);
    observer.observe(target,{attributes:true,attributeFilter:['data-local-count']});
    return ()=>observer.disconnect();
  },[target,localCount]);
  const entries=all?currentSavings(undefined,now,true):townSavings(area?.state,count,now,area?.city,brands);
  const place=area?.city ? area.city+', '+area.state : 'your area';
  const scoped=(path:string)=>area?withDirectoryLocation(path,area):path;
  return <section className="town-savings" aria-label={all?'Savings catalog':'More ways to save near '+place}>
    <div className="town-savings-heading"><h2>{all?'Fuel, shopping & entertainment': 'More ways to save'}</h2>
      {!all && <a href="/national-deals">All national &amp; regional savings ↗</a>}</div>
    {entries.length>0 && <><p className="town-savings-note">{all?'Official sources and offer finders. Regional availability varies.':'Local deals come first. These shared offers and finders can help you save near '+place+'; check participating locations.'}</p>
      <div className="town-savings-grid">{entries.map(entry=><SavingsCard key={entry.id} entry={entry}/>)}</div></>}
    {!all && <div className="town-savings-footer"><a href={scoped('/events')}>Find local events</a><a href="https://www.recreation.gov/" target="_blank" rel="noopener noreferrer">Explore nearby activities ↗</a><a href={scoped('/signup?intent=community')}>Own a local business? List it free</a><a href={scoped('/business/promotions')}>Post a local deal</a></div>}
  </section>;
}

