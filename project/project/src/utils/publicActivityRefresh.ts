import type { PublicActivity } from '../../shared/publicBusinessActivity';
export const PUBLIC_ACTIVITY_REFRESH_MS=5*60_000;
export function shouldRefreshPublicActivity(lastRequest:number,now:number,visible:boolean){
 return visible&&now-lastRequest>=PUBLIC_ACTIVITY_REFRESH_MS;
}
export function currentPublicActivity(rows:ActivityRows,kind:string,now:number){
 return rows.filter(row=>Date.parse(row.ends_at)>now&&(kind==='events'||Date.parse(row.starts_at)<=now));
}
type ActivityRows=PublicActivity[];
