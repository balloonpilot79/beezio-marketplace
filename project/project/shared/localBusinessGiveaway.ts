export const localGiveawayId = (value:unknown): value is string => typeof value==='string' &&
 /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const localGiveawayPath = (id:string)=>'/giveaways/local/'+id;
export type LocalCampaign = {claim_id:string;rules:string;starts_at:string;ends_at:string;drawn_at:string|null;entry_count:number|null;notified_at:string|null;fulfilled_at:string|null};
export type LocalGiveaway = {id:string;business_name:string;store_slug:string;city:string;state:string;prize_cents:number;artwork:string|null;campaign:LocalCampaign};
export const localGiveawayOpen = (c:LocalCampaign, now=Date.now()) => !c.drawn_at && now>=Date.parse(c.starts_at)&&now<Date.parse(c.ends_at);
