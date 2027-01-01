// Source contract only: no network, visitor identifier, cookies or storage here.
export type TownEdition = { state:string; townKey:string };
export type CampaignSignal = 'impression'|'click';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const validCampaignId = (value: unknown): value is string => typeof value==='string' && uuid.test(value);
const states = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));
export function canonicalCampaignEdition(path: unknown): TownEdition|null {
  if (typeof path !== 'string' || path.length>110) return null;
  const match = /^\/directory\/([a-z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(path);
  if(!match || !states.has(match[1].toUpperCase()) || match[2].length>80) return null;
  return {state:match[1].toUpperCase(),townKey:match[2]};
}
export function nativeDealCampaignMarker(record: unknown): string|undefined {
  if (!record || typeof record!=='object') return;
  const r = record as Record<string,unknown>;
  if (r.native !== true || !validCampaignId(r.measurementPromotionId) ||
      r.id !== 'beezio-'+r.measurementPromotionId ||
      r.url !== 'https://beezio.co/deals/'+r.measurementPromotionId) return;
  return r.measurementPromotionId;
}
export function campaignDestinationMatches(url: unknown, id:string): boolean {
  if (!validCampaignId(id) || typeof url !== 'string' || url.length>1500) return false;
  try {
    const parsed=new URL(url);
    return (parsed.origin==='https://beezio.co'||parsed.origin==='https://www.beezio.co') &&
      !parsed.username&&!parsed.password && parsed.pathname==='/deals/'+id;
  } catch { return false; }
}
type Seen = {id:string; since:number; last:number};
type ViewSample = {id:string; element:object; now:number; ratio:number; foreground:boolean; imageLoaded:boolean; connected:boolean};
// One page-instance only. A second rendering of a card does not add a second
// impression or click, and removal/background/visibility loss resets dwell.
export class CampaignPageObservation {
  private readonly dwell = new Map<object, Seen>();
  private readonly emitted = new Set<string>();
  remove(element:object) { this.dwell.delete(element); }
  hide() { this.dwell.clear(); }
  sample(sample:ViewSample): CampaignSignal|undefined {
    const {id,element,now,ratio,foreground,imageLoaded,connected}=sample;
    const key=id+':impression';
    if (!validCampaignId(id) || this.emitted.has(key) || !foreground || !imageLoaded || !connected ||
      !Number.isFinite(now) || !Number.isFinite(ratio) || ratio<0.5 || ratio>1) {
      this.dwell.delete(element); return;
    }
    const previous=this.dwell.get(element);
    if (!previous || previous.id!==id || now<previous.last) {
      this.dwell.set(element,{id,since:now,last:now}); return;
    }
    previous.last=now;
    if (now-previous.since<1000) return;
    this.dwell.delete(element); this.emitted.add(key); return 'impression';
  }
  click(id:string,href:string,trusted:boolean,markedAction:boolean): CampaignSignal|undefined {
    const key=id+':click';
    if(!trusted||!markedAction||!campaignDestinationMatches(href,id)||this.emitted.has(key))return;
    this.emitted.add(key); return 'click';
  }
}
