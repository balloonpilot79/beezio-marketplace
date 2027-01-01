import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { townDirectDeals, townDirectDealSearchData } from './townDirectDeals';
import { currentTownSpecials } from '../src/utils/townSpecials';
import { reviewedDealPhoto } from '../src/utils/reviewedDealPhoto';
import localSpecials from '../public/data/local-specials.json';

const now=Date.parse('2026-12-31T21:00:00Z');
const expired=Date.parse('2027-01-14T20:15:00Z');
const towns=[
  ['fernandina-beach','Fernandina Beach',['fernandina-beach-tastys-tuesday-kids','fernandina-beach-amelia-museum-free-fridays']],
  ['mount-dora','Mount Dora',['mount-dora-froggers-sunday-pizza']],
  ['new-smyrna-beach','New Smyrna Beach',['new-smyrna-beach-marine-discovery-eco-tour','new-smyrna-beach-marine-discovery-free-grounds']],
] as const;
const allIds=towns.flatMap(([, , ids])=>ids);
describe('First-party Florida local value',()=>{
 it.each(towns)('%s has exact-local reviewed deals with real source and matching photos',(slug,city,ids)=>{
  const page=townDirectDeals('FL',slug,now)!;
  expect(page).toBeTruthy();
  expect(page.deals.filter(d=>(allIds as readonly string[]).includes(d.id)).map(d=>d.id).sort()).toEqual([...ids].sort());
  const active=currentTownSpecials(localSpecials,{city,state:'FL'},now);
  for(const id of ids){
    const offer=active.find(o=>o.id===id)!;
    const art=reviewedDealPhoto(offer);
    expect(offer).toBeTruthy();
    expect(offer.expiryKind).toBe('review');
    expect(offer.merchantEndsAt).toBeUndefined();
    expect(offer.sourceUrl).toMatch(/^https:\/\//);
    if(art){expect(art.credit).toContain('resized');expect(art.source).toContain('commons.wikimedia.org');expect(existsSync('public'+art.url)).toBe(true);}
    else {expect(page.deals.find(d=>d.id===id)?.photo).toBeNull();expect(townDirectDealSearchData('FL',slug,now,id)?.content).toContain(offer.sourceUrl.replaceAll('&','&amp;'));}
    expect(currentTownSpecials(localSpecials,{city,state:'FL'},expired).some(o=>o.id===id)).toBe(false);
  }
  console.info(city,'direct/local:',page.deals.length,'regional attraction:',page.regionalAttractions.length,'national attraction:',page.nationalAttractions.length);
 });
 it('never distributes restaurant-only deals to another town; destination attractions remain correctly labeled',()=>{
  const other=townDirectDeals('FL','orlando',now)!;
  expect(other.deals.some(d=>(allIds as readonly string[]).includes(d.id))).toBe(false);
  const florida=other.regionalAttractions.filter(d=>(allIds as readonly string[]).includes(d.id));
  expect(florida).toHaveLength(3);
  expect(florida.map(d=>d.destination.city)).toEqual(expect.arrayContaining(['Fernandina Beach','New Smyrna Beach']));
  const iowa=townDirectDeals('IA','ottumwa',now)!;
  const nationwide=iowa.nationalAttractions.filter(d=>(allIds as readonly string[]).includes(d.id));
  expect(nationwide).toHaveLength(3);
  expect(nationwide.every(d=>d.destination.state==='FL')).toBe(true);
 });
 it('makes the next eligible Friday and holiday closure clear and distinguishes free grounds from paid tours',()=>{
   const fern=townDirectDeals('FL','fernandina-beach',now)!;
   const museum=fern.deals.find(d=>d.id==='fernandina-beach-amelia-museum-free-fridays')!;
   expect(museum.terms).toContain('CLOSED Friday Jan 1, 2027');
   expect(museum.terms).toContain('Jan 8');
   const nsb=townDirectDeals('FL','new-smyrna-beach',now)!;
   const free=nsb.deals.find(d=>d.id==='new-smyrna-beach-marine-discovery-free-grounds')!;
   expect(free.terms).toContain('separate fees');
   expect(free.terms).toContain('Closed Dec 31 and Jan 1');
   expect(nsb.deals.find(d=>d.id==='new-smyrna-beach-marine-discovery-eco-tour')!.terms).toContain('before paying');
 });
});
