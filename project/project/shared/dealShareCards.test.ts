import {describe,it,expect} from 'vitest';
import {dealCardAsset,dealShareSvg,DEAL_SHARE_INVITE,DEAL_SHARE_RETURN,shareTextWidth,wrapShareText} from './dealShareCards';
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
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
