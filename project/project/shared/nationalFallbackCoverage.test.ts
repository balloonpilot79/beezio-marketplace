import {describe,it,expect} from 'vitest';
import {townSavings,savingsCatalog} from './savingsCatalog';
import {realChainPhoto} from '../src/utils/reviewedDealPhoto';
import {existsSync} from 'node:fs';
import {townDirectDealSearchData} from './townDirectDeals';
const now=Date.parse('2026-12-30T21:10:00Z');
describe('useful nationwide fallback without false local claims',()=>{
 it('provides real offers even with missing manifest, explicit local participation warning',()=>{
  const result=townSavings('IA',0,now,'A new unverified city',[]);
  const cards=result.filter(x=>x.placementScope==='national-check');
  expect(cards.length).toBeGreaterThan(0);
  expect(cards.every(x=>['offer','program','official-code'].includes(x.kind)&&x.terms.includes('not verified'))).toBe(true);
  expect(cards.some(x=>x.id==='mcd-fries'&&x.photoKey==='mcd-fries')).toBe(true);
  expect(townSavings('IA',4,now,'A new unverified city',[]).some(x=>x.placementScope==='national-check')).toBe(false);
  const raw=townDirectDealSearchData('IA','new-unverified-city',now)!;
  expect(raw.content).toContain('Free medium fries');
  expect(raw.content).toContain('Local branch not verified');
  expect(raw.noindex).toBe(true); // do not index thin replicated fallback-only pages.
 });
});

describe('deal imagery matches the offer rather than a generic brand item',()=>{
 it('assigns different photos to steak dining, wings, tenders, Whoppers and sandwich meals',()=>{
  const expected: Record<string,string>={
   'muse-dec30-47':'texas-early-dine','texas-roadhouse-vip':'texas-roadhouse',
   'muse-dec30-15':'popeyes-tenders','muse-dec30-16':'popeyes-wings','popeyes-welcome':'popeyes',
   'muse-dec30-5':'burger-king-whopper','muse-dec30-7':'burger-king-whopper','muse-dec30-6':'burger-king',
   'subway-reported-fl699':'subway-single','subway-reported-fl1299':'subway','subway-reported-meal999':'subway-meal',
  };
  for(const [id,key] of Object.entries(expected)){
   expect(savingsCatalog.find(x=>x.id===id)?.photoKey,id).toBe(key);
   expect(realChainPhoto[key]?.alt,id).toMatch(/representative|Texas Roadhouse/i);
   expect(realChainPhoto[key]?.source,id).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
   if(realChainPhoto[key]?.licenseLabel==='Public domain')expect(realChainPhoto[key]?.licenseLabel,id).toBe('Public domain');
   else expect(realChainPhoto[key]?.license,id).toMatch(/^https:\/\/creativecommons\.org\//);
  }
  expect(realChainPhoto['texas-early-dine'].alt).toContain('not an actual Texas Roadhouse');
  expect(realChainPhoto['popeyes-wings'].alt).toContain('not Popeyes');
 });
 it('all catalog photo keys resolve to credited local assets',()=>{
  for(const entry of savingsCatalog.filter(x=>x.photoKey)){
   const photo=realChainPhoto[entry.photoKey!];
   expect(photo,entry.id).toBeDefined();
   expect(photo.alt,entry.id).toBeTruthy();
   expect(photo.source,entry.id).toBeTruthy();
   expect(photo.credit,entry.id).toBeTruthy();
   expect(photo.licenseLabel,entry.id).toBeTruthy();
   expect(existsSync(new URL('../public'+photo.url,import.meta.url)),entry.id).toBe(true);
  }
 });
});
