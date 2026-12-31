import { expect, it } from 'vitest';
import { groupTownFeedMarkup } from './daytonaMarket.js';

it('keeps full photo cards together so short links do not create empty grid cells', () => {
  const output = groupTownFeedMarkup([
    '<article class="feed-post">Angell &amp; Phelps</article>',
    '<div class="orlando-directory-links">Mobile car detailing</div>',
    '<article class="feed-post">Copperline Coffee</article>',
    '<div class="orlando-directory-links">Custom wedding cake</div>',
  ]);
  const [photos, compact] = output.split('data-town-compact-grid');
  expect(photos).toContain('Angell &amp; Phelps');
  expect(photos).toContain('Copperline Coffee');
  expect(photos).not.toContain('Mobile car detailing');
  expect(compact).toContain('Mobile car detailing');
  expect(compact).toContain('Custom wedding cake');
});
it('collapses empty groups without hiding the visible listings', () => {
  expect(groupTownFeedMarkup(['<div>Short listing</div>'])).toContain('data-town-photo-grid hidden');
  expect(groupTownFeedMarkup(['<article class="feed-post">Only photo</article>'])).toContain('data-town-compact-grid hidden');
});

it('provides source-backed visual coupon data on the three Florida homepages', async () => {
 const {townHomeModel}=await import('./daytonaMarket.js');
 for (const [town,city,id] of [
  ['daytona-beach','Daytona Beach','daytona-comfort-inn-holiday-2026'],
  ['kissimmee','Kissimmee','kissimmee-legacy-third-night-2027'],
  ['fort-lauderdale','Fort Lauderdale','fort-lauderdale-maren-advance-2027'],
 ]) {
  const model=townHomeModel(town,{city,state:'FL'},Date.parse('2026-12-30T16:30:00Z'));
  expect(model.localDeals.find(x=>x.id===id)).toMatchObject({publicCoupon:true,kind:'lodging',art:expect.any(String),url:expect.stringMatching(/^https:\/\//)});
 }
});

it('routes current location-matched lodging and regional attractions out of the main daily deals list', async()=>{
 const {townHomeModel}=await import('./daytonaMarket.js');
 const {couponPlacement}=await import('../../shared/couponPlacement');
 const {couponIllustration}=await import('../../shared/couponIllustration');
 const now=Date.parse('2026-12-30T16:30:00Z');
 const fl=townHomeModel('daytona-beach',{city:'Daytona Beach',state:'FL'},now);
 expect(fl.localDeals.filter(d=>couponPlacement(d.kind)==='lodging').map(d=>d.id)).toContain('daytona-comfort-inn-holiday-2026');
 expect(fl.localDeals.filter(d=>couponPlacement(d.kind)==='daily').map(d=>d.id)).not.toContain('daytona-comfort-inn-holiday-2026');
 expect(fl.regionalAttractions.map(d=>d.id)).toContain('orlando-gatorland-visit-orlando-2026');
 const ia=townHomeModel('ottumwa',{city:'Ottumwa',state:'IA'},now);
 expect(ia.regionalAttractions.map(d=>d.id)).not.toContain('orlando-gatorland-visit-orlando-2026');
 expect(couponIllustration('fuel')).toContain('<rect');
 expect(couponIllustration('fuel')).not.toEqual(couponIllustration('restaurant'));
});
