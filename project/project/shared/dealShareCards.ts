import { escapeHtml, SEARCH_ORIGIN } from './searchMetadata.ts';
export const DEAL_SHARE_INVITE='Local businesses, come join us for FREE! Create your free store.';
export const DEAL_SHARE_RETURN='Check back daily for new deals.';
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
function wrap(text:string, max:number, count:number){
 const words=text.trim().split(/\s+/);let line='';const lines:string[]=[];
 for(const word of words){if(line&&(line+' '+word).length>max){lines.push(line);line=word;if(lines.length>=count)break;}else line+=(line?' ':'')+word;}
 if(lines.length<count&&line)lines.push(line);
 if(lines.join(' ').length<text.trim().length&&lines.length===count) lines[count-1]=lines[count-1].replace(/…$/,'')+'…';
 return lines;
}
export function dealShareSvg({title,merchant,terms,location,hasPhoto,credit='',representative=false}:{title:string;merchant:string;terms:string;location:string;hasPhoto:boolean;credit?:string;representative?:boolean}){
 const x=hasPhoto?635:55, max=hasPhoto?33:64;
 const txt=(str:string,y:number,size:number,weight=700,color='#172c43',px=x)=>`<text x="${px}" y="${y}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${escapeHtml(str)}</text>`;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">'+
 `<rect x="${hasPhoto?610:20}" y="20" width="${hasPhoto?570:1160}" height="498" rx="24" fill="#fff8ec"/>`+
 txt('DAILY DEAL',60,20,800,'#c9282f')+
 wrap(merchant,hasPhoto?28:57,2).map((v,i)=>txt(v,104+32*i,27)).join('')+
 wrap(title,max,3).map((v,i)=>txt(v,188+43*i,36,800)).join('')+
 wrap(location,hasPhoto?43:95,1).map(v=>txt(v,329,21,700,'#536273')).join('')+
 wrap(terms,hasPhoto?49:110,3).map((v,i)=>txt(v,365+i*26,18,400,'#536273')).join('')+
 txt('Check terms & participation before buying.',487,18,700,'#c9282f')+
 (hasPhoto?'<rect x="20" y="464" width="570" height="54" rx="8" fill="#172c43"/>'+txt(representative?'Representative photo • See source on deal page':'Photo • See source on deal page',483,15,700,'#fff',30)+txt(credit.slice(0,70),505,13,400,'#fff',30):'')+
 '<rect y="532" width="1200" height="98" fill="#f9cb3d"/>'+
 txt('beezio.  |  Shop Local. Sell Everywhere.',563,28,800,'#172c43',25)+txt(DEAL_SHARE_INVITE,594,21,700,'#172c43',25)+txt(DEAL_SHARE_RETURN,618,17,700,'#172c43',25)+'</svg>';
}
