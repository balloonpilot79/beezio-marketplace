import DailyDealShareButton from './DailyDealShareButton';
import CopyOfferCode from './CopyOfferCode';
import {trackVisitorAction} from '../lib/visitorConversionAnalytics';
import { chainDealVisual } from '../utils/reviewedDealPhoto';
import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { currentSavings, townSavings, savingsValueRank, savingsQuickFacts, type SavingsEntry } from '../../shared/savingsCatalog';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';
import './townSavings.css';
import DealImageCredit from './DealImageCredit';

export function OfficialOfferQR({url, label, visible=false}: {url:string;label:string;visible?:boolean}) {
  return <details className="town-savings-qr" open={visible || undefined}><summary>Scan official link</summary>
    <div className="town-savings-qr-code"><QRCodeSVG value={url} size={132} level="M" marginSize={4} title={label}/></div>
    <small>Opens the merchant or price finder. Not a checkout barcode.</small>
  </details>;
}

function SavingsCardVisual({entry}:{entry:SavingsEntry}) {
 const actual=chainDealVisual(entry.merchant,entry.photoKey);if(!actual)return null;
 return <figure className="town-savings-visual real-savings-photo"><img src={actual.url} alt={actual.alt} width="540" height="540" loading="lazy" decoding="async" style={{objectFit:'contain',background:'#fff'}}/>{actual.source && <DealImageCredit source={actual.source} credit={actual.credit} license={actual.license} licenseLabel={actual.licenseLabel} kind={actual.brandMark?'Logo':'Brand sign photo'}/>}</figure>;
}

function SavingsCard({entry}: {entry:SavingsEntry}) {
  const facts=savingsQuickFacts(entry);
  return <article className="town-savings-card real-savings-card">
    <div className="real-savings-copy"><div className="real-savings-heading"><div className="town-savings-card-heading"><span>{entry.category}</span><span>{entry.states ? 'Regional' : 'Nationwide'} · {entry.kind === 'finder' ? 'Finder' : entry.kind==='program'?'Rewards / menu program':entry.kind==='reported-code'?'Reported online code':entry.kind==='reported-offer'?'Reported deal':'Offer'}</span></div>
    <strong>{entry.merchant}</strong><h3>{entry.title}</h3><p>{entry.placementScope==='national-check'?(entry.states?'Regional':'National')+' offer · Local store not verified. Choose a participating location.':entry.placementScope==='directory-match'?'Chain listed in this town · Confirm participation and offer terms':entry.kind==='program'?'Official current benefit · confirm eligibility':(entry.kind==='reported-code'||entry.kind==='reported-offer')?'Reported savings · confirm in cart':'Choose your participating location'}</p>
    {facts.length>0 && <p className="text-xs font-medium">{facts.join(' · ')}</p>}</div>
    <div className="real-savings-actions"><CopyOfferCode id={entry.id} url={entry.url} showMerchantLink={false}/><a onClick={()=>{if(entry.kind!=='finder')trackVisitorAction('local_offer_click',{action_kind:'official_offer',item_kind:'deal'});}} className="town-savings-primary" href={entry.url} target="_blank" rel="noopener noreferrer">{entry.kind==='finder' ? 'Check current savings' : 'Get the deal'} ↗</a>
    {entry.kind!=='finder' && <DailyDealShareButton path={'/national-deals?coupon='+encodeURIComponent(entry.id)} title={entry.title+' at '+entry.merchant}/> }
    {entry.secondary && <div className="town-savings-secondary">{entry.secondary.map(link=><a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">{link.label} ↗</a>)}</div>}
    <details className="town-savings-qr"><summary>{(entry.kind==='reported-code'||entry.kind==='reported-offer')?'Redemption & details':'Official source & details'}</summary><p>{entry.terms}</p><OfficialOfferQR url={entry.url} label={'Open '+entry.merchant+' official link'}/></details></div></div>
    <SavingsCardVisual entry={entry}/>
  </article>;
}

export default function TownSavingsFallback({area, target, localCount=0, all=false, brands, home=false}: {area?:DirectoryLocation|null;target?:Element|null;localCount?:number;all?:boolean;brands?:string[];home?:boolean}) {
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
  const localEntries=townSavings(area?.state,count,now,area?.city,brands);
  const nationalHome=home&&!area?.city;
  const current = nationalHome ? currentSavings(undefined,now) : all ? currentSavings(undefined,now,true) : localEntries;
  const photoBacked = (entry:SavingsEntry) => Boolean(chainDealVisual(entry.merchant,entry.photoKey));
  const homeRank = (entry:SavingsEntry) => savingsValueRank(entry)+(entry.category==='Food' ? 0 : .25);
  const rankedHome = current.filter(photoBacked).sort((a,b)=>homeRank(a)-homeRank(b));
  const firstPerMerchant = new Set<string>();
  const firstPerPhoto = new Set<string>();
  const distinctHome = rankedHome.filter(entry=>{
    const merchant=(entry.brandKey || entry.merchant).toLowerCase().replace(/[^a-z0-9]/g,'');
    const photo=chainDealVisual(entry.merchant,entry.photoKey)!.url;
    if(firstPerMerchant.has(merchant)||firstPerPhoto.has(photo))return false;
    firstPerMerchant.add(merchant);
    firstPerPhoto.add(photo);
    return true;
  });
  const selected=typeof window!=='undefined'&&all?new URLSearchParams(window.location.search).get('coupon'):null;
  const entries = home ? [...distinctHome.slice(0,6),...current.filter(entry=>!photoBacked(entry))] : [...current].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected)||Number(b.placementScope==='directory-match')-Number(a.placementScope==='directory-match')||homeRank(a)-homeRank(b));
  const place=area?.city ? area.city+', '+area.state : 'your area';
  const scoped=(path:string)=>area?withDirectoryLocation(path,area):path;
  return <section className="town-savings" aria-label={home?'Daily Deals':all?'Savings catalog':'More ways to save near '+place}>
    <div className="town-savings-heading"><h2>{home ? (nationalHome?'National Daily Deals': 'Daily Deals') : all?'Fuel, shopping & entertainment': 'More ways to save'}</h2>
      {!all && <a href="/national-deals">All national &amp; regional savings ↗</a>}</div>
    {entries.length>0 && <><p className="town-savings-note">{nationalHome?'Official offers and reported codes from nationwide chains. Select a participating location and confirm the offer before ordering.':all?'Official offers, reported online codes and offer finders. Participation varies.':'Local deals come first. National and regional offers are not confirmed at local stores unless explicitly stated; choose a participating location and check the terms.'}</p>
      <div className="town-savings-grid">{entries.filter(photoBacked).map(entry=><SavingsCard key={entry.id} entry={entry}/>)}</div>{entries.some(entry=>!photoBacked(entry)) && <details className="bz-source-list"><summary>More official offers and sources</summary><ul>{entries.filter(entry=>!photoBacked(entry)).map(entry=><li key={entry.id}><a href={entry.url} target="_blank" rel="noreferrer">{entry.merchant} · {entry.title}</a><small>{entry.terms}</small><CopyOfferCode id={entry.id} url={entry.url}/>{entry.kind!=='finder'&&<DailyDealShareButton path={'/national-deals?coupon='+encodeURIComponent(entry.id)} title={entry.title+' at '+entry.merchant}/>}</li>)}</ul></details>}</>}
    {home && <a className="main-street-all-savings" href="/national-deals">Browse all Daily Deals &amp; official offer sources →</a>}
    {!all && !home && <div className="town-savings-footer"><a href={scoped('/events')}>Find local events</a><a href="https://www.recreation.gov/" target="_blank" rel="noopener noreferrer">Explore nearby activities ↗</a><a href={scoped('/signup?intent=community')}>Own a local business? List it free</a><a href={scoped('/business/promotions')}>Post a local deal</a></div>}
  </section>;
}

