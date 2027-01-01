import {describe,it,expect} from 'vitest';
import {dealCardAsset,dealShareSvg,DEAL_SHARE_PHOTO,DEAL_SHARE_INVITE,DEAL_SHARE_RETURN,shareTextWidth,wrapShareText} from './dealShareCards';
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {selectedNationalDeal} from '../hosting-cloudflare/public-search';
describe('individual daily deal share cards',()=>{
 it('gives each deal its own static card and validates paths',()=>{
  expect(dealCardAsset('/directory/ia/ottumwa/deals/subway-menu')).toBe('/share/daily/ia/ottumwa/subway-menu.jpg');
  expect(dealCardAsset('/national-deals?coupon=subway-reported-fl699')).toBe('/share/daily/national/subway-reported-fl699.jpg');
  expect(dealCardAsset('https://other.example/national-deals?coupon=subway')).toBeNull();
  expect(dealCardAsset('/national-deals?coupon=../../secret')).toBeNull();
 });
 it('includes a single Beezio footer, free business invitation, and clear conditions',()=>{
  const svg=dealShareSvg({title:'Footlong from $6.99',merchant:'Subway',terms:'Reported online code; confirm your cart.',location:'Nationwide',hasPhoto:true});
  expect(svg).toContain('Subway'); expect(svg).toContain(DEAL_SHARE_INVITE); expect(svg).toContain(DEAL_SHARE_RETURN); expect(svg).toContain('Reported online code');
  expect(svg.match(/beezio\./gi)).toHaveLength(1);
 });
 it('fits long attraction headlines inside the card, including large bold glyphs',async()=>{
  const titles=['Free birthday admission with one paid ticket','Free museum admission on Sunday mornings and first Fridays','$3 general admission for eligible EBT/WIC families','$109 VIP SkyWheel group package for up to four','Up to 15% off Rolex 24 two-day grandstand admission'];
  for(const title of titles){
   const svg=dealShareSvg({title,merchant:'Anderson Abruzzo Albuquerque International Balloon Museum',terms:'Offer valid on the date, with all eligibility restrictions. See official terms.',location:'Albuquerque, NM',hasPhoto:true,credit:'Dallas Krentzel · archival exhibit (2013) · resized · CC BY 2.0'});
   const heading=[...svg.matchAll(/<text x="635" y="(\d+)"[^>]*>(.*?)<\/text>/g)].filter(m=>+m[1]>=188&&+m[1]<320).map(m=>m[2]).join(' ');
   expect(heading).toBe(title);
   expect(svg).toContain('CC BY 2.0');
   const {data,info}=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
   let clearMargin=true;
   for(let y=151;y<317;y++)for(let x=1157;x<1178;x++){
    const i=(y*info.width+x)*info.channels;
    // The right margin inside the cream panel must remain free of dark text.
    if(!(data[i]>170&&data[i+1]>170&&data[i+2]>170))clearMargin=false;
   }
   expect(clearMargin).toBe(true);
  }
  const wide=wrapShareText('WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW',515,36,3);
  expect(wide.lines.every(line=>shareTextWidth(line,36)<=515)).toBe(true);
 });
 it('leaves the entire share photograph uncovered and prints the small credit outside it',async()=>{
  const photo=DEAL_SHARE_PHOTO;
  expect(photo.top+photo.height).toBe(photo.creditTop);
  const realSource='public/deal-art/verified-local/blank-park-animal.webp';
  const metadata=await sharp(realSource).metadata();
  expect([metadata.width,metadata.height]).toEqual([1000,672]);
  const svg=dealShareSvg({title:'Zoo membership savings',merchant:'Blank Park Zoo',terms:'See source for terms',location:'Des Moines, IA',hasPhoto:true,credit:'Carl Wycoff from Nevada, USA · archival venue · resized · CC BY 2.0'});
  expect(svg).toContain('Carl Wycoff');
  expect(svg).toContain('CC BY 2.0');
  const {data,info}=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  for(const [x,y] of [[photo.left+2,photo.top+2],[photo.left+200,photo.creditTop-2],[photo.left+photo.width-2,photo.creditTop-2]])expect(data[(y*info.width+x)*info.channels+3]).toBe(0);
  const band=(photo.creditTop+2)*info.width*info.channels+(photo.left+2)*info.channels;
  expect(data[band+3]).toBe(255);
  expect(data[band]).toBeGreaterThan(240);
 });
 it('uses compact photo credits in normal flow on shadow-root, direct and national savings cards',()=>{
  const get=(path:string,selector:string,property:string,width=760)=>{
   const declarations:string[]=[];
   postcss.parse(readFileSync(path,'utf8')).walkRules(rule=>{
    if(rule.parent?.type==='atrule'){
      const max=/max-width:\s*(\d+)px/.exec(rule.parent.params),min=/min-width:\s*(\d+)px/.exec(rule.parent.params);
      if(max&&width>Number(max[1])||min&&width<Number(min[1]))return;
    }
    if(rule.selectors?.includes(selector))rule.walkDecls(property,decl=>{declarations.push(decl.value);});
   });
   return declarations.at(-1);
  };
  const shadow='src/components/mainStreetApproved.css',shadowCaption='.market.town-main-street .deal-flyer .post-media figcaption';
  const direct='src/components/localDealVisual.css',directCaption='.bz-deal-photo figcaption';
  const savings='src/components/townSavings.css',savingsCaption='.town-savings-visual figcaption';
  for(const [path,selector] of [[shadow,shadowCaption],[direct,directCaption],[savings,savingsCaption]]){
   expect(get(path,selector,'position')).toBe('static');
   expect(get(path,selector,'font-size')).toBe('11px');
   expect(get(path,selector,'background')).toBe('#fff');
  }
  expect(get(shadow,'.market.town-main-street .deal-flyer-main','grid-template-columns')).toBe('minmax(0,1fr)');
  expect(get(shadow,'.market.town-main-street .deal-flyer-main','grid-template-columns',390)).toBe('minmax(0,1fr) minmax(96px,34%)');
  expect(get(shadow,shadowCaption,'position',390)).toBe('static');
  expect(get(shadow,shadowCaption,'font-size',390)).toBe('11px');
  expect(get(shadow,'.market.town-main-street .deal-flyer .post-media img','position')).toBe('static');
  expect(get(savings,savingsCaption,'grid-row')).toBe('2');
  expect(get(direct,'.bz-offer-visual','grid-template-columns')).toBe('minmax(0,1fr)');
  expect(get(shadow,'.share-poster [data-share-photo] figure.post-media figcaption','position')).toBe('static');
 });
 it('keeps public shopper pages light and modal headings legible on white',()=>{
  const css=readFileSync('src/styles/beezio-discovery.css','utf8');
  const modal=readFileSync('src/components/giveawayDiscovery.css','utf8');
  expect(css).toContain('.main-street-public{background:#f8f5ef!important;color:#102c48!important');
  expect(css).toContain('.main-street-public :is(h1,h2,h3,h4){color:#102c48');
  expect(css).toContain('background-color:#fff;border-color:#dce1e6;color:#102c48');
  expect(modal).toContain('.local-business-share-dialog h2{color:#152d42!important');
 });
 it('returns one exact current national deal and rejects a stale or unknown id',()=>{
  const now=Date.parse('2026-12-30T23:00:00Z');
  expect(selectedNationalDeal('subway-reported-fl699',now)?.title).toContain('Footlong');
  expect(selectedNationalDeal('subway-reported-fl699',Date.parse('2027-02-01T00:00:00Z'))).toBeNull();
  expect(selectedNationalDeal('not-a-deal',now)).toBeNull();
 });
});
