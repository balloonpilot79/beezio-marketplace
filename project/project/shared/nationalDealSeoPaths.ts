import { currentSavings } from './savingsCatalog';
import { corporateCouponFeed } from './corporateCouponPolicy';
import { mergeCampaigns } from './corporateCampaigns';
import curatedFeed from '../public/data/local-specials.json';
import { nationalTravelSpecials } from '../src/utils/townSpecials';
import { SEARCH_ORIGIN } from './searchMetadata';

export const nationalCouponPath = (id:string) => '/national-deals?coupon='+encodeURIComponent(id);
// Exact active cards already visible on the national catalog. Do not submit
// a second legacy ID for the same offer, search/finder URLs or expired rows.
export function nationalDealSitemapUrls(now=Date.now()) {
  const offers=currentSavings(undefined,now,true).filter(row=>row.kind!=='finder');
  const travel=nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)),now);
  return [...new Set([...offers,...travel].map(row=>row.id))]
    .filter(id=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))
    .map(id=>SEARCH_ORIGIN+nationalCouponPath(id));
}
