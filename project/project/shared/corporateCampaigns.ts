import registry from './corporateCampaigns.json' with {type:'json'};
type Location={id:string;city:string;state:string;address:string;timezone:string;sourceUrl:string;verifiedAt:string;endsAt:string;enabled:boolean};
type Campaign={id:string;enabled:boolean;officialHosts:string[];merchant:string;title:string;description:string;priceLabel:string;availabilityLabel:string;category:string;endLocal:string;locations:Location[]};
export type CampaignRegistry={version:number;campaigns:Campaign[]};
export const campaignRegistry: CampaignRegistry=registry;
// One campaign, separate evidence and switch for each actual branch/town.
// An unchecked row always replaces the legacy row with nothing.
export function mergeCampaigns(input:unknown,matrix:CampaignRegistry=campaignRegistry){
 const feed=input as {version?:number;offers?:Array<{id?:string}>};
 if(feed?.version!==1||!Array.isArray(feed.offers)||matrix.version!==1)return input;
 const managedIds=new Set(matrix.campaigns.flatMap(c=>c.locations.map(l=>l.id)));
 const existing=feed.offers.filter(row=>!managedIds.has(row.id??''));
 const expanded=matrix.campaigns.flatMap(c=>c.enabled===true?c.locations.flatMap(l=>{
   let source:URL;try{source=new URL(l.sourceUrl)}catch{return []}
   const verified=Date.parse(l.verifiedAt),ends=Date.parse(l.endsAt);
   if(l.enabled!==true||!l.id||!l.address||!l.city||!/^[A-Z]{2}$/.test(l.state)||source.protocol!=='https:'||!c.officialHosts?.includes(source.hostname)||!Number.isFinite(verified)||!Number.isFinite(ends)||ends<=verified||!l.endsAt.startsWith(c.endLocal))return [];
   return [{id:l.id,city:l.city,state:l.state,merchant:c.merchant,title:c.title,description:c.description+' Confirm this offer at '+l.address+'.',priceLabel:c.priceLabel,startsAt:l.verifiedAt,endsAt:l.endsAt,timezone:l.timezone,sourceUrl:l.sourceUrl,verifiedAt:l.verifiedAt,availabilityLabel:c.availabilityLabel,category:c.category}];
 }):[]);
 return {...feed,offers:[...existing,...expanded]};
}
