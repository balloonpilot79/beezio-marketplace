import { escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';
export const DEAL_SHARE_INVITE='Local businesses, come join us for FREE! Create your free store.';
export const DEAL_SHARE_RETURN='Check back daily for new deals.';
// The picture is physically composited above its own credit band, never underneath it.
export const DEAL_SHARE_PHOTO={left:20,top:20,width:570,height:430,creditTop:450,creditHeight:68} as const;
export function dealCardAsset(path:string):string|null{
  const url=new URL(path,SEARCH_ORIGIN);
  if(url.origin!==SEARCH_ORIGIN)return null;
  const local=/^\/directory\/([a-z]{2})\/([a-z0-9-]+)\/deals\/([a-z0-9-]+)$/.exec(url.pathname);
  if(local)return '/share/daily/'+local.slice(1).join('/')+'.jpg';
  if(url.pathname==='/national-deals'){
    const id=url.searchParams.get('coupon');
    return id&&/^[a-z0-9-]{1,120}$/.test(id)?'/share/daily/national/'+id+'.jpg':null;
  }
  return null;
}
// Conservative glyph-width estimates for DejaVu Sans/Arial. Character counts
// alone clip long, bold words inside the two-column card.
export function shareTextWidth(text:string,size:number){
 return Array.from(text).reduce((sum,c)=>sum+(
  /\s/u.test(c)?0.38:/[MW@%&mw]/u.test(c)?1.10:/[ilIjtf.,:;!|’']/u.test(c)?0.54:
  /[A-Z]/u.test(c)?0.86:/[0-9$]/u.test(c)?0.73:/[a-z-]/u.test(c)?0.74:1.05
 ),0)*size;
}
export function wrapShareText(text:string,width:number,size:number,count:number){
 const lines:string[]=[]; let line='';
 const fits=(value:string)=>shareTextWidth(value,size)<=width;
 for(const word of text.trim().split(/\s+/u).filter(Boolean)){
  if(line&&fits(line+' '+word)){line+=' '+word;continue;}
  if(line){lines.push(line);line='';}
  for(const c of Array.from(word)){
   if(line&&!fits(line+c)){lines.push(line);line=c;}else line+=c;
  }
 }
 if(line)lines.push(line);
 const truncated=lines.length>count;
 const visible=lines.slice(0,count);
 if(truncated&&visible.length){
  let last=visible[visible.length-1];
  while(last&&!fits(last+'…'))last=Array.from(last).slice(0,-1).join('');
  visible[visible.length-1]=last+'…';
 }
 return {lines:visible,truncated};
}
function fitted(text:string,width:number,large:number,small:number,count:number){
 for(let size=large;size>=small;size--){
  const result=wrapShareText(text,width,size,count);
  if(!result.truncated||size===small)return {...result,size};
 }
 return {lines:[],truncated:false,size:small};
}
export function dealShareSvg({title,merchant,terms,location,hasPhoto,credit='',representative=false,brandMark=false,brandSign=false}:{title:string;merchant:string;terms:string;location:string;hasPhoto:boolean;credit?:string;representative?:boolean;brandMark?:boolean;brandSign?:boolean}){
 const x=hasPhoto?635:55, width=hasPhoto?515:1090;
 const titleLayout=fitted(title,width,36,28,3);
 const merchantLayout=fitted(merchant,width,27,21,2);
 const creditSegments=credit.split(' · ');
 const lastCredit=creditSegments[creditSegments.length-1]||'';
 const hasLicense=/^(CC(?:0| BY(?:-SA)? [0-9.]+)|Public domain)$/i.test(lastCredit);
 const creditLayout=fitted(hasLicense?creditSegments.slice(0,-1).join(' · '):credit,535,12,10,hasLicense?2:3);
 const creditLines=hasLicense?[...creditLayout.lines,lastCredit]:creditLayout.lines;
 const txt=(str:string,y:number,size:number,weight=700,color='#172c43',px=x)=>`<text x="${px}" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${escapeHtml(str)}</text>`;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">'+
 `<rect x="${hasPhoto?610:20}" y="20" width="${hasPhoto?570:1160}" height="498" rx="24" fill="#fff8ec"/>`+
 txt('DAILY DEAL',60,20,800,'#c9282f')+
 merchantLayout.lines.map((v,i)=>txt(v,104+32*i,merchantLayout.size)).join('')+
 titleLayout.lines.map((v,i)=>txt(v,188+(titleLayout.size+7)*i,titleLayout.size,800)).join('')+
 wrapShareText(location,width,21,1).lines.map(v=>txt(v,329,21,700,'#536273')).join('')+
 wrapShareText(terms,width,18,3).lines.map((v,i)=>txt(v,365+i*26,18,400,'#536273')).join('')+
 txt('Check terms & participation before buying.',487,18,700,'#c9282f')+
 (hasPhoto?'\x3crect x="'+DEAL_SHARE_PHOTO.left+'" y="'+DEAL_SHARE_PHOTO.creditTop+'" width="'+DEAL_SHARE_PHOTO.width+'" height="'+DEAL_SHARE_PHOTO.creditHeight+'" fill="#fff8ec"/>'+txt(brandMark?'Merchant logo • Identification only':brandSign?'Brand sign photo • Not the selected branch':representative?'Representative photo • See source on deal page':'Photo • See source on deal page',465,12,700,'#475569',30)+creditLines.map((v,i)=>txt(v,480+13*i,hasLicense&&i===creditLines.length-1?11:creditLayout.size,400,'#475569',30)).join(''):'')+
 '<rect y="532" width="1200" height="98" fill="#f9cb3d"/>'+
 txt('beezio.  |  Shop Local. Sell Everywhere.',563,28,800,'#172c43',25)+txt(DEAL_SHARE_INVITE,594,21,700,'#172c43',25)+txt(DEAL_SHARE_RETURN,618,17,700,'#172c43',25)+'</svg>';
}
