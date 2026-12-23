import { MAIN_STREET_HEADLINE, MAIN_STREET_TAGLINE } from '../../shared/mainStreetBrand';
import TownSavingsFallback from './TownSavingsFallback';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import DiscoveryHeader from './DiscoveryHeader';
import ActivityShareButton from './ActivityShareButton';
import TownHomeShelf from './TownHomeShelf';
import './mainStreetApproved.css';
import TownHomeProductRail from './TownHomeProductRail';
import { localFrontDoorScopePath } from '../utils/localFrontDoorRouting';
import { useTownDiscoveryView } from '../lib/townDiscoveryAnalytics';
import { communities, countyPath, countyName, activeCountyEvents,activeCountyOffers } from '../../shared/granvilleGuide';
import '../styles/beezio-home.css';
import './unifiedStandardTownHome.css';
import './townShowcase.css';
import './granvilleCountyGuide.css';
const area={city:countyName,state:'NC',zip:''};
export default function GranvilleCountyGuide({ initialTown, giveawayEmbed = false }: {initialTown?:string; giveawayEmbed?:boolean}) {
 useTownDiscoveryView(area);
 const {search,hash}=useLocation();
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),30_000);return ()=>clearInterval(id)},[]);
 useEffect(()=>{if(giveawayEmbed)return;const prev=document.title;document.title='Discover Granville County Local | Beezio';return ()=>{document.title=prev}},[giveawayEmbed]);
 useEffect(()=>{const target=hash.slice(1)||initialTown;if(communities.some(t=>t.slug===target))requestAnimationFrame(()=>document.getElementById(target!)?.scrollIntoView({block:'start'}))},[hash,initialTown]);
 const scoped=(path:string,city=countyName)=>{const u=new URL(path,'https://beezio.co');u.searchParams.set('city',city);u.searchParams.set('state','NC');const p=new URLSearchParams(search); for(const k of ['ref','ambassador','recruit','influencer','ic']){const v=p.get(k);if(v&&/^[A-Za-z0-9_-]{1,64}$/.test(v))u.searchParams.set(k,v)}return u.pathname+u.search+u.hash};
 const activeDeals=activeCountyOffers(now),activeEvents=activeCountyEvents(now);
 const townPhoto=(name:string)=>communities.find(t=>t.name===name)!;
 const sourcePhoto=(name:string,url:string)=>{const t=townPhoto(name);return <figure className="granville-offer-photo"><a href={url} target="_blank" rel="noreferrer"><img src={t.photo} alt={t.caption+" · see local offer or event"} loading="lazy"/></a><figcaption>{t.caption} · <a href={t.source}>{t.credit}</a> · <a href={t.license}>License</a></figcaption></figure>};
 return <div className="hm-page discovery-page discovery-town-page granville-guide"><DiscoveryHeader area={area} showSectionLinks={false}/><main className="hm-wrap town-compact-wrap granville-content">
 <header className="granville-hero"><div><p className="unified-town-kicker">Granville County, NC</p><h1>{MAIN_STREET_HEADLINE}</h1><p className="main-street-tagline">{MAIN_STREET_TAGLINE}</p><p>Explore our five communities, find local businesses, deals and events, or shop from merchants across the country.</p><nav className="unified-town-actions" aria-label="County actions"><Link className="unified-town-primary" to={scoped('/marketplace?area=local&town_shop=1')}>Shop local</Link><Link to={localFrontDoorScopePath('nationwide',area,search)}>Shop nationwide</Link><Link to={scoped('/signup?intent=sell')}>Sell an item</Link><Link to={scoped('/earn')}>Earn with Beezio</Link><Link to={scoped('/signup?intent=community')}>List your business free</Link><Link to={scoped('/signup?intent=sell')}>Open a free store</Link></nav><ActivityShareButton path={countyPath} title="Discover Granville County Local"/></div><figure><img src={communities[0].photo} alt={communities[0].caption}/><figcaption><a href={communities[0].source}>Indy beetle, CC0 · historic Oxford courthouse</a></figcaption></figure></header>
 {!giveawayEmbed && <TownHomeShelf area={area}/>}
 {!giveawayEmbed && <TownHomeProductRail area={area} marketplacePath={localFrontDoorScopePath('nationwide', area, search)} />}
 <nav aria-label="Granville County communities" className="granville-nav">{communities.map(t=><a key={t.slug} href={'#'+t.slug}>{t.name}</a>)}<a href="#county-deals">Daily Deals</a><a href="#county-events">Upcoming events</a></nav>
 {activeDeals.length>0&&<section id="county-deals" className="unified-town-section"><div className="hm-section-heading"><h2>Daily Deals</h2><Link to="/national-deals">National coupons</Link></div><div className="granville-summary">{activeDeals.map(d=><article key={d.title} className="granville-summary-item">{sourcePhoto(d.town,d.url)}<a href={d.url} target="_blank" rel="noreferrer"><strong>{d.title}</strong></a><span>{d.name} · {d.town}</span><small>{d.detail}</small><a href={d.url} target="_blank" rel="noreferrer">See merchant offer ↗</a></article>)}</div></section>}
 {!giveawayEmbed && <TownSavingsFallback area={area} localCount={activeDeals.length}/>}
 <section className="unified-town-section"><div className="hm-section-heading"><h2>Lodging</h2></div><p>Find lodging in Oxford or see more verified visitor information across the county.</p><div className="granville-nav"><a href="#oxford">Explore Oxford lodging</a><a href="https://visitgranvillenc.com/where-to-stay/" target="_blank" rel="noreferrer">County lodging guide</a></div></section>
 <section className="unified-town-section"><div className="hm-section-heading"><h2>Homes, Land, Cars, Trucks &amp; Rentals</h2></div><div className="granville-nav">{communities.map(t=><Link key={t.slug} to={scoped('/real-estate',t.name)}>{t.name} properties</Link>)}<Link to={scoped('/vehicles','Oxford')}>Browse vehicles near Oxford</Link></div></section>
 {activeEvents.length>0&&<section id="county-events" className="unified-town-section"><div className="hm-section-heading"><h2>Upcoming Events</h2></div><div className="granville-summary">{activeEvents.map(d=><article key={d.name} className="granville-summary-item">{sourcePhoto(d.town,d.url)}<a href={d.url} target="_blank" rel="noreferrer"><strong>{d.name}</strong></a><span>{d.town} · {d.date}</span><small>{d.detail}</small><a href={d.url} target="_blank" rel="noreferrer">See event details ↗</a></article>)}</div></section>}

 <section className="unified-town-section" aria-label="Explore local communities"><div className="hm-section-heading"><h2>Explore Granville County</h2></div><div className="granville-cards">{communities.map(t=><article key={t.slug} id={t.slug} className="granville-community"><img loading="lazy" width="960" height="540" src={t.photo} alt={t.caption}/><div className="granville-card-body"><p className="granville-photo-label">{t.caption} · <a href={t.source}>{t.credit}</a> · <a href={t.license}>License</a></p><h3>{t.name}</h3><p>{t.intro}</p><ul>{t.places.map(p=><li key={p.name}><a href={p.url} target="_blank" rel="noreferrer"><strong>{p.name}</strong><span>{p.detail} ↗</span></a></li>)}</ul><div className="granville-nav"><Link to={scoped('/marketplace?area=local&town_shop=1',t.name)}>Shop {t.name}</Link><Link to={scoped('/stores?scope=local',t.name)}>Browse businesses</Link><Link className="unified-town-primary" to={scoped('/signup?intent=community',t.name)}>List your {t.name} business free</Link></div></div></article>)}</div></section>
 <section className="unified-town-section"><h2>Shop local, sell everywhere</h2><p>These are sourced local guide picks. Businesses can list themselves free; deals and event details are subject to merchant or organizer availability.</p><div className="granville-nav"><Link to={localFrontDoorScopePath('nationwide',area,search)}>Shop nationwide</Link><Link to="/site-index/">Site Index</Link><a href="https://visitgranvillenc.com/" target="_blank" rel="noreferrer">Official visitor information</a></div></section>
 </main></div>;
}
