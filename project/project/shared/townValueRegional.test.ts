import {describe,it,expect} from 'vitest';
import {townDirectDeals,townDirectDealSearchData,townIndividualDealSitemapUrls} from './townDirectDeals';
import {nationalTravelSpecials} from '../src/utils/townSpecials';
import {corporateCouponFeed} from './corporateCouponPolicy';
import feed from '../public/data/local-specials.json';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';

const now=Date.parse('2026-12-31T15:40:00Z');
const entries=[
 ['ND','grand-forks','grand-forks-pizza-ranch-funzone-mondays','50% off arcade play'],
 ['NE','grand-island','grand-island-pizza-ranch-kids-tuesday','Free child buffet'],
 ['NH','concord','concord-papa-ginos-first-app-cheese-pizza','Free small cheese pizza']
] as const;
describe('three new towns get truly local deals',()=>{
 it('shows the actual verified offer on the town route with exact share and official link, not another city',async()=>{
  for(const [state,city,id,price] of entries){
   const page=townDirectDeals(state,city,now)!;
   const deal=page.deals.find(x=>x.id===id);
   expect(deal,id).toBeDefined();expect(deal?.art).toBe(price);
   expect(deal?.sharePath).toBe('/directory/'+state.toLowerCase()+'/'+city+'/deals/'+id);
   expect(deal?.url).toMatch(/^https:\/\//);
   expect(deal?.photo?.source).toContain('commons.wikimedia.org');expect(deal?.photo?.credit).toBeTruthy();expect(deal?.photo?.licenseLabel).toBeTruthy();
   expect((await sharp(readFileSync('public'+deal!.photo!.url)).metadata()).format).toBe('webp');
   expect(townDirectDealSearchData(state,city,now,id)?.content).toContain(deal?.photo?.url);
   expect(townIndividualDealSitemapUrls(now)).toContain('https://beezio.co'+deal?.sharePath);
   for(const [s,c] of entries.filter(x=>x[2]!==id))expect(townDirectDeals(s,c,now)!.deals.some(x=>x.id===id)).toBe(false);
  }
 });
 it('does not present the held Grand Forks kids-free claim, or assign location-specific deals nationwide',()=>{
  expect(townDirectDeals('ND','grand-forks',now)!.deals.some(x=>x.id==='grand-forks-pizza-ranch-kids-tuesday')).toBe(false);
  expect(townDirectDeals('IA','ottumwa',now)!.deals.some(x=>entries.some(y=>y[2]===x.id))).toBe(false);
  expect(nationalTravelSpecials(corporateCouponFeed(feed),now).some(x=>entries.some(y=>y[2]===x.id))).toBe(false);
 });
 it('displays redemption days/requirements accurately and expires unrefreshed after 14 days',()=>{
  expect(townDirectDeals('ND','grand-forks',now)!.deals.find(x=>x.id===entries[0][2])?.sub).toContain('Mondays only');
  expect(townDirectDeals('NE','grand-island',now)!.deals.find(x=>x.id===entries[1][2])?.terms).toContain('one child age 12 or younger');
  expect(townDirectDeals('NH','concord',now)!.deals.find(x=>x.id===entries[2][2])?.terms).toContain('first-download-only');
  const expired=Date.parse('2027-01-14T15:38:01Z');
  for(const [s,c,id] of entries)expect(townDirectDeals(s,c,expired)!.deals.some(x=>x.id===id)).toBe(false);
 });
});
