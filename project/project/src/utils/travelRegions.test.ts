import { describe,it,expect } from 'vitest';
import { filterDestinations, regionalDestinationList, travelRegion, travelRegions } from './travelRegions';
import feed from '../../public/data/local-specials.json';
import { nationalTravelSpecials, regionalAttractionSpecials } from './townSpecials';
import {corporateCouponFeed} from '../../shared/corporateCouponPolicy';
import {readFileSync} from 'node:fs';
import {reviewedDealPhoto} from './reviewedDealPhoto';
import {isAttractionPhotoHeld,heldAttractionPhotoIds} from './attractionPhotoReview';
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
 it('covers every active travel and resident attraction with actual attributed photo or an explicit visual hold',async()=>{
   const rows=[...travel,...regionalAttractionSpecials(source,{city:'Pensacola',state:'FL'},time)];
   const checked=new Set<string>();
   for(const deal of rows){if(checked.has(deal.id))continue;checked.add(deal.id);const photo=reviewedDealPhoto({id:deal.id,offer:deal.title});if(isAttractionPhotoHeld(deal.id)){expect(photo,deal.id).toBeNull();continue;}expect(photo,deal.id).toBeTruthy();expect(photo?.source,deal.id).toContain('commons.wikimedia.org');expect(photo?.credit).toBeTruthy();expect(photo?.licenseLabel).toBeTruthy();expect((await sharp(readFileSync('public'+photo!.url)).metadata()).format).toBe('webp');}
   expect(checked.size).toBeGreaterThanOrEqual(24);
 });
});

it('raw search pages include region and photo-backed destination cards',async()=>{
 const {nationalSearchData}=await import('../../hosting-cloudflare/public-search');
 const {townDirectDealSearchData}=await import('../../shared/townDirectDeals');
 const html=nationalSearchData(time).content;expect(html).toContain('Midwest destinations');expect(html).toContain('South destinations');expect(html).toContain('dollywood-eagle.webp');expect(html).not.toContain('topgolf-vegas.webp');expect(html).toContain('data-attraction-source="west-des-moines-topgolf-daly-2027"');expect(html).toContain('https://topgolf.com/us/des-moines/');
 const ia=townDirectDealSearchData('IA','ottumwa',time)!.content;expect(ia).toContain('Destination: Chicago, IL');expect(ia).toContain('field-museum.webp');expect(ia).not.toContain('Destination: Pigeon Forge, TN');
});

describe('Northeast and West regional expansion',()=>{
 const now=Date.parse('2026-12-31T15:15:00Z');
 const offers=nationalTravelSpecials(corporateCouponFeed(feed),now);
 const northeast=['boston-citypass-four-attractions','philadelphia-citypass-c3','boston-museum-science-ebt-wic'];
 const west=['seattle-citypass-five-attractions','san-diego-citypass-seaworld-three','monterey-bay-aquarium-museums-for-all'];
 it('shows the six new destination deals in their correct regions and never in the local Ottumwa feed',async()=>{
  const { currentTownSpecials }=await import('./townSpecials');
  for(const [region,ids] of [['Northeast',northeast],['West',west]] as const){
   const filtered=filterDestinations(offers,region,'');
   for(const id of ids){
    expect(filtered.some(d=>d.id===id)).toBe(true);
    expect(currentTownSpecials(corporateCouponFeed(feed),{city:'Ottumwa',state:'IA'},now).some(d=>d.id===id)).toBe(false);
   }
  }
  expect(filterDestinations(offers,'Northeast','Boston').filter(d=>northeast.includes(d.id))).toHaveLength(2);
  expect(filterDestinations(offers,'West','California').filter(d=>west.includes(d.id))).toHaveLength(2);
  expect(nationalTravelSpecials(corporateCouponFeed(feed),Date.parse('2027-01-14T15:13:01Z')).some(d=>[...northeast,...west].includes(d.id))).toBe(false);
 });
 it('includes real locally hosted photos with license and source for every new deal in raw search HTML',async()=>{
  const {nationalSearchData}=await import('../../hosting-cloudflare/public-search');
  const html=nationalSearchData(now).content;
  expect(html).toContain('Northeast destinations');expect(html).toContain('West destinations');
  for(const id of [...northeast,...west]){
   const photo=reviewedDealPhoto({id});
   expect(photo?.source).toContain('commons.wikimedia.org');expect(photo?.credit).toBeTruthy();expect(photo?.licenseLabel).toBeTruthy();
   expect((await sharp(readFileSync('public'+photo!.url)).metadata()).format).toBe('webp');
   expect(html).toContain(photo!.url);
  }
 });
});

it('preserves every held offer record, correct terms and direct official links without its old visual or a fallback image',async()=>{
  const {currentTownSpecials}=await import('./townSpecials');
  const {townDirectDeals,townDirectDealSearchData}=await import('../../shared/townDirectDeals');
  const {selectedNationalDeal,nationalSearchData}=await import('../../hosting-cloudflare/public-search');
  const now=Date.parse('2027-01-01T15:00:00Z');
  const active=corporateCouponFeed(feed).offers;
  expect(heldAttractionPhotoIds).toHaveLength(10);
  for(const id of heldAttractionPhotoIds){
    const raw=active.find(d=>d.id===id)!;
    expect(raw,id).toBeTruthy();
    expect(reviewedDealPhoto({id,image:'https://example.org/wrong-photo.webp'}),id).toBeNull();
    expect(currentTownSpecials(corporateCouponFeed(feed),{city:raw.city,state:raw.state},now).some(d=>d.id===id),id).toBe(true);
    const slug=raw.city.toLowerCase().replace(/[^a-z0-9]+/g,'-');
    const detail=townDirectDeals(raw.state,slug,now)?.deals.find(d=>d.id===id);
    if(detail){expect(detail.photo).toBeNull();expect(detail.url).toBe(raw.sourceUrl);const page=townDirectDealSearchData(raw.state,slug,now,id)!;expect(page.content).toContain(raw.sourceUrl);}
    if(raw.nationalTravel&&raw.audience!=='resident-only'){
      expect(nationalSearchData(now).content).toContain('data-attraction-source="'+id+'"');
      const selected=selectedNationalDeal(id,now);expect(selected?.content).toContain(raw.sourceUrl);
    }
  }
});
