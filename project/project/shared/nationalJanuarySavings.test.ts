import {describe,it,expect} from 'vitest';
import {existsSync} from 'node:fs';
import {currentSavings,savingsCatalog,townSavings,savingsQuickFacts,scheduledNationalShareOffers} from './savingsCatalog';
import {realChainPhoto} from '../src/utils/reviewedDealPhoto';
import evidence from '../../../scripts/local-offers/national-offer-sources.json';
import {currentNationalCoupons} from './legacyNationalCoupons.js';
import {nationalDealSitemapUrls} from './nationalDealSeoPaths';
import {dealCardAsset} from './dealShareCards';

const ids=['muse-dec30-6','muse-dec30-8','muse-dec30-20','muse-dec30-23','muse-dec30-34','muse-dec30-38','wendys-frosty-key-tag-2027','dunkin-jan2027-munchkins-three-free'];
const date=(s:string)=>Date.parse(s);
const current=(id:string,s:string)=>currentSavings('IA',date(s)).find(row=>row.id===id);
const january='2027-01-09T12:00:00Z';

describe('January national savings: one verified campaign, all eligible towns',()=>{
 it.each(ids)('%s has one source, no duplicate, credited photo and exact recheck identity',(id)=>{
  const offers=savingsCatalog.filter(row=>row.id===id);
  expect(offers).toHaveLength(1);
  const row=offers[0];
  expect(['offer','program']).toContain(row.kind);
  expect(row.reportSource).toBe('merchant public page');
  expect(row.terms).toMatch(/participating/i);
  const proof=evidence.filter(source=>source.id===id);
  expect(proof).toHaveLength(1);
  expect(proof[0]).toMatchObject({url:row.url,title:row.title,terms:row.terms,expires:row.expires??null});
  expect(proof[0].evidenceTerms.length).toBeGreaterThanOrEqual(3);
  expect(date(row.reviewBy!)-date(row.checked+'T00:00:00Z')).toBeLessThanOrEqual(14*86400_000);
  const photo=realChainPhoto[row.photoKey!];
  expect(photo.source).toContain('commons.wikimedia.org');
  expect(photo.credit).toContain('resized');
  expect(existsSync(new URL('../public'+photo.url,import.meta.url))).toBe(true);
  for(const city of ['QA town one','QA town two']){
   const card=townSavings('IA',1,date(january),city,[row.brandKey!]).find(x=>x.id===id);
   expect(card?.placementScope).toBe('directory-match');
   expect(townSavings('IA',1,date(january),city,['target']).some(x=>x.id===id)).toBe(false);
  }
  expect(current(id,'2027-01-14T00:00:00Z')).toBeUndefined();
 });
 it('preserves exact currently published Dec 31 offers and conservative absolute cutoffs',()=>{
  const tonight='2026-12-31T20:40:00Z';
  for(const id of ['muse-dec30-6','muse-dec30-8','muse-dec30-20','muse-dec30-23','muse-dec30-38','wendys-frosty-key-tag-2027','subway-reported-fl699']){
    expect(current(id,tonight)).toBeTruthy();
  }
  expect(current('dunkin-jan2027-munchkins-three-free',tonight)).toBeUndefined();
  // Exact catalog cutoffs are Eastern midnight, conservative where a local
  // merchant timezone is not documented. Never invent a later expiry.
  const before='2027-01-01T04:59:59Z', cutoff='2027-01-01T05:00:00Z';
  for(const id of ['subway-reported-fl699','subway-reported-fl1299','subway-reported-meal999','arbys-dec-fries']){
    expect(current(id,before)).toBeTruthy();
    expect(current(id,cutoff)).toBeUndefined();
  }
  expect(savingsQuickFacts(current('subway-reported-fl699',before)!)).toContain('Reported end Dec 31');
  const noMerchantDeadline=current('muse-dec30-6',tonight)!;
  expect(noMerchantDeadline.reviewBy).toBeTruthy();
  expect(savingsQuickFacts(noMerchantDeadline).some(f=>/^Ends |^Reported end /.test(f))).toBe(false);
 });
 it('prepares bounded future share assets without exposing the offer in active routes or sitemap',()=>{
  const now=date('2026-12-31T20:40:00Z');
  const future=scheduledNationalShareOffers(now);
  expect(future.map(row=>row.id).sort()).toEqual(['muse-dec30-34','dunkin-jan2027-munchkins-three-free'].sort());
  for(const row of future){
    const link='/national-deals?coupon='+row.id;
    expect(dealCardAsset(link)).toBe('/share/daily/national/'+row.id+'.jpg');
    expect(currentSavings(undefined,now,true).some(active=>active.id===row.id)).toBe(false);
    expect(nationalDealSitemapUrls(now).some(url=>url.endsWith(link))).toBe(false);
  }
  expect(scheduledNationalShareOffers(date('2027-01-08T10:00:00Z'))).toHaveLength(0);
 });
 it('does not show a future offer prematurely or renew an expired coupon',()=>{
  expect(current('dunkin-jan2027-munchkins-three-free','2027-01-08T09:59:59Z')).toBeUndefined();
  expect(current('dunkin-jan2027-munchkins-three-free','2027-01-08T10:00:00Z')).toBeTruthy();
  expect(current('dunkin-jan2027-munchkins-three-free','2027-01-15T05:00:00Z')).toBeUndefined();
  expect(current('subway-reported-fl699','2027-01-01T05:00:00Z')).toBeUndefined();
  expect(current('wendys-frosty-key-tag-2027','2027-02-01T05:00:00Z')).toBeUndefined();
  expect(current('wendys-frosty-key-tag-2027',january)?.terms).toMatch(/\$3.*Jan\. 31.*another purchase.*Dec\. 31, 2027/);
 });
 it('hands Dunkin Meal Deal from the old dated card to the updated shared offer without duplicate cards',()=>{
  const handoff='2027-01-01T05:00:00Z';
  expect(currentNationalCoupons(date(handoff)-1).some((row:any)=>row.id==='dunkin-six-meal')).toBe(true);
  expect(current('muse-dec30-34','2027-01-01T04:59:59Z')).toBeUndefined();
  expect(currentNationalCoupons(date(handoff)).some((row:any)=>row.id==='dunkin-six-meal')).toBe(false);
  expect(current('muse-dec30-34',handoff)).toBeTruthy();
 });
 it('does not imply a local store exists in unmatched towns',()=>{
  for(const state of ['IA','FL','AK','WA']){
   const cards=townSavings(state,0,date(january),'QA remote town',[]);
   expect(cards.filter(x=>x.kind!=='finder').every(x=>x.placementScope==='national-check'&&x.terms.includes('not verified'))).toBe(true);
  }
 });
});
