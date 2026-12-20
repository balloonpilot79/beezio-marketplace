import React from 'react';
import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import Footer from './Footer';
import TownGiveawayBanner,{giveawayLink,giveawayMarket,pickRandomTownBusiness,randomBusinessLink} from './TownGiveawayBanner';
describe('local giveaway discovery entry links',()=>{
 it('preserves town and permitted attribution, excludes arbitrary target values',()=>{
  const area={city:'Pigeon Forge',state:'TN',zip:''};
  expect(giveawayLink(area,'?ref=ABC&bad=xxx&listing=bad',true)).toBe('/giveaways?market=pigeon-forge-tn&ref=ABC#giveaway-entry');
  expect(giveawayLink(null,'?ref=not%20valid',true)).toBe('/giveaways#giveaway-entry');
  expect(giveawayMarket({city:'Granville County',state:'NC',zip:''})).toBe('granville-county-nc');
 });
 it('keeps a clear free entry path, without saying a share is mandatory',()=>{
  const html=renderToStaticMarkup(<MemoryRouter><TownGiveawayBanner area={{city:'Ottumwa',state:'IA',zip:''}}/></MemoryRouter>);
  expect(html).toContain('Share a local business');expect(html).toContain('#giveaway-free-entry-footer');expect(html).toContain('No purchase or sharing required');expect(html).not.toContain('Enter free without sharing');expect(html).not.toContain('Share to enter');
 });
});

describe('random local business picker',()=>{
 const area={city:'Ottumwa',state:'IA',zip:''};
 const p={category:'restaurants' as const,page:1,url:'https://example.invalid/page'};
 const row={id:'node-12',name:'Local cafe',category:p.category,page:p.page};
 it('randomly uses published listing in the requested town and preserves tracking',async()=>{
  const alt={...row,id:'node-13',name:'Local shop'};
  const target=await pickRandomTownBusiness(area,new AbortController().signal,{
   readPages:async market=>{expect(market).toBe('ottumwa-ia');return [p]},
   readBusinesses:async page=>{expect(page).toBe(p);return [row,alt]},
   readStores:async()=>[],random:()=>.99
  });
  expect(target).toMatchObject({listing:'node-13',category:'restaurants',page:'1',title:'Local shop',market:'ottumwa-ia'});
  expect(randomBusinessLink(area,'?ref=ABC',target!)).toBe('/giveaways?market=ottumwa-ia&ref=ABC&listing=node-13&category=restaurants&page=1#giveaway-entry');
 });
 it('uses only local real public storefronts when a map page is unavailable',async()=>{
  const store=(city:string,slug:string)=>({slug,name:slug,image:null,storePath:'/store/'+slug,businessOwnerId:'owner',directory:{city,state:'IA'}});
  const d={readPages:async()=>undefined,readBusinesses:async()=>[],readStores:async()=>[store('Ottumwa','christiansicecream'),store('Pella','wrong-town')] as any,random:()=>0};
  expect(await pickRandomTownBusiness(area,new AbortController().signal,d)).toMatchObject({store:'christiansicecream',market:'ottumwa-ia',url:'https://beezio.co/store/christiansicecream'});
  expect(await pickRandomTownBusiness({city:'Knoxville',state:'IA',zip:''},new AbortController().signal,d)).toBeUndefined();
 });
 it('does not substitute a different town on empty or failing results',async()=>{
  expect(await pickRandomTownBusiness(area,new AbortController().signal,{readPages:async()=>{throw Error('fail')},readBusinesses:async()=>[],readStores:async()=>[],random:()=>0})).toBeUndefined();
 });
});

it('keeps the free entry and official rules visible in the actual site footer',()=>{ const html=renderToStaticMarkup(<MemoryRouter initialEntries={['/directory/ia/ottumwa?ref=ABC']}><Footer compact/></MemoryRouter>);expect(html).toContain('id="giveaway-free-entry-footer"');expect(html).toContain('Terms and Conditions');expect(html).toContain('Free entry and official rules');expect(html).toContain('market=ottumwa-ia&amp;ref=ABC#giveaway-entry'); });
