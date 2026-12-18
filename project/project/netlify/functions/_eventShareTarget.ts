import { isActivityId, activityPath } from '../../shared/publicBusinessActivity';
import { townReviewedEvents } from '../../shared/townReviewedEvents';
import { townPath } from '../../shared/townSeo';
import { contentSlug, validContentId } from '../../shared/townContentPaths';
import type { GiveawayTarget } from './_giveawayTargets';

/** Share analytics only. Does not turn an event into a giveaway entry target. */
export async function resolveEventShareTarget(raw:Record<string,unknown>, fetcher=fetch, now=Date.now()):Promise<GiveawayTarget>{
 const market=typeof raw.market==='string'?raw.market:'',event=typeof raw.event==='string'?raw.event:'';
 if(!townPath(market)||!validContentId(event)||raw.store||raw.listing)throw Error('Invalid local event');
 const state=market.slice(-2),city=market.slice(0,-3);
 if(isActivityId(event)){
  const response=await fetcher('https://beezio.co/.netlify/functions/public-business-activity?'+new URLSearchParams({kind:'events',id:event}),{signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Event unavailable');
  const {activity}=await response.json();
  if(!activity||activity.id!==event||typeof activity.title!=='string'||!activity.title.trim()||typeof activity.city!=='string'||contentSlug(activity.city)!==city||activity.state?.toLowerCase()!==state||!(Date.parse(activity.ends_at)>now))throw Error('Event not in town or expired');
  return {id:'event:'+event,market,title:activity.title,url:'https://beezio.co'+activityPath('events',event)};
 }
 const row=townReviewedEvents(state,city,now)?.events.find(row=>row.id===event);
 if(!row)throw Error('Unknown reviewed event');
 return {id:'event:'+market+':'+event,market,title:row.title,url:'https://beezio.co'+row.path};
}
