import { describe,it,expect } from 'vitest';
import { filterDestinations, regionalDestinationList, travelRegion, travelRegions } from './travelRegions';
import feed from '../../public/data/local-specials.json';
import { nationalTravelSpecials, regionalAttractionSpecials } from './townSpecials';
import {corporateCouponFeed} from '../../shared/corporateCouponPolicy';
import {readFileSync} from 'node:fs';
import {reviewedDealPhoto} from './reviewedDealPhoto';
import sharp from 'sharp';
const time=Date.parse('2026-12-31T13:52:00Z');
const source=corporateCouponFeed(feed);
const travel=nationalTravelSpecials(source,time);
describe('destination regional discovery',()=>{
 it('maps all 50 states and DC exactly once',()=>{const states=Object.values(travelRegions).flat();expect(states).toHaveLength(51);expect(new Set(states).size).toBe(51);});
 it('shows regional Chicago value from Ottumwa without claiming it is local, and nationwide Tennessee by search',()=>{
   const near=regionalAttractionSpecials(source,{city:'Ottumwa',state:'IA'},time);const regional=regionalDestinationList(near,travel,'IA');
   expect(regional.find(d=>d.id==='chicago-field-museum-museums-for-all')?.destination).toEqual({city:'Chicago',state:'IL'});
   expect(regional.some(d=>d.merchant==='Dollywood')).toBe(false);
   expect(filterDestinations(travel,'South','pigeon forge tennessee').some(d=>d.merchant==='Dollywood')).toBe(true);
   expect(filterDestinations(travel,'Midwest','west des moines').some(d=>d.merchant==='Topgolf')).toBe(true);
   expect(travel.some(d=>d.audience==='resident-only')).toBe(false);
   expect(travelRegion('IA')).toBe('Midwest');
 });
 it('covers every active travel and resident attraction with an actual readable, attributed local photo',async()=>{
   const rows=[...travel,...regionalAttractionSpecials(source,{city:'Pensacola',state:'FL'},time)];
   const checked=new Set<string>();
   for(const deal of rows){if(checked.has(deal.id))continue;checked.add(deal.id);const photo=reviewedDealPhoto({id:deal.id,offer:deal.title});expect(photo,deal.id).toBeTruthy();expect(photo?.source,deal.id).toContain('commons.wikimedia.org');expect(photo?.credit).toBeTruthy();expect(photo?.licenseLabel).toBeTruthy();expect((await sharp(readFileSync('public'+photo!.url)).metadata()).format).toBe('webp');}
   expect(checked.size).toBeGreaterThanOrEqual(24);
 });
});

it('raw search pages include region and photo-backed destination cards',async()=>{
 const {nationalSearchData}=await import('../../hosting-cloudflare/public-search');
 const {townDirectDealSearchData}=await import('../../shared/townDirectDeals');
 const html=nationalSearchData(time).content;expect(html).toContain('Midwest destinations');expect(html).toContain('South destinations');expect(html).toContain('dollywood-eagle.webp');expect(html).toContain('topgolf-vegas.webp');
 const ia=townDirectDealSearchData('IA','ottumwa',time)!.content;expect(ia).toContain('Destination: Chicago, IL');expect(ia).toContain('field-museum.webp');expect(ia).not.toContain('Destination: Pigeon Forge, TN');
});
