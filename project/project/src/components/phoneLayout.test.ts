import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import postcss,{type Rule,type Declaration} from 'postcss';
const sheet=(name:string)=>postcss.parse(readFileSync(new URL(name,import.meta.url),'utf8'));
function declarationsAt(name:string,selectorFragment:string,property:string,width:number){
 const result:Declaration[]=[];
 sheet(name).walkRules((rule:Rule)=>{
  if(!rule.selector.includes(selectorFragment))return;
  if(selectorFragment==='.deal-flyer-phone-terms'&&rule.selector.endsWith('>summary'))return;
  if(rule.parent?.type==='atrule'){
   const params=rule.parent.params;
   const max=/max-width:\s*(\d+)px/.exec(params),min=/min-width:\s*(\d+)px/.exec(params);
   if(max&&width>Number(max[1])||min&&width<Number(min[1]))return;
  }
  rule.walkDecls(property,d=>{result.push(d)});
 });
 return result.map(d=>[d.value,d.important]);
}
describe('phone visual regression and desktop scope (stylesheet cascade, not browser pixel measurements)',()=>{
 it.each([375,390])('preserves the town photo and compact offer grid at %ipx',width=>{
   expect(declarationsAt('../styles/beezio-discovery.css','.main-street-front-photo','display',width).at(-1)?.[0]).toBe('flex');
   expect(declarationsAt('../styles/beezio-discovery.css','.main-street-front-photo img','height',width).at(-1)?.[0]).toMatch(/100px/);
   expect(declarationsAt('../styles/beezio-discovery.css','.main-street-front-photo figcaption','position',width).at(-1)?.[0]).toBe('static');
   expect(declarationsAt('../styles/beezio-discovery.css','.front-device-location','min-height',width).at(-1)?.[0]).toBe('44px');
   expect(declarationsAt('./mainStreetApproved.css','.editorial-sun-photo','display',width).at(-1)).toEqual(['block',true]);
   expect(declarationsAt('./mainStreetApproved.css','.editorial-sun-photo','min-height',width).at(-1)?.[0]).toMatch(/100px/);
   expect(declarationsAt('./mainStreetApproved.css','.main-street-wordmark','color',width).at(-1)).toEqual(['#102c48',true]);
   expect(declarationsAt('./mainStreetApproved.css','.main-street-wordmark','-webkit-text-fill-color',width).at(-1)).toEqual(['#102c48',true]);
   expect(declarationsAt('./mainStreetApproved.css','.main-street-area-picker summary','min-height',width).at(-1)?.[0]).toBe('44px');
   expect(declarationsAt('./mainStreetApproved.css','.market.town-main-street>.bar','grid-template-areas',width).at(-1)?.[0]).toContain('brand town account');
   expect(declarationsAt('./mainStreetApproved.css','.deal-flyer-main','grid-template-columns',width).at(-1)?.[0]).toMatch(/96px,34%/);
   expect(declarationsAt('./mainStreetApproved.css','.deal-flyer .post-media figcaption','position',width).at(-1)).toEqual(['static',true]);
   expect(declarationsAt('./mainStreetApproved.css','.deal-flyer-phone-terms','display',width).at(-1)?.[0]).toBe('block');
   expect(declarationsAt('./mainStreetApproved.css','.deal-flyer .post-actions :is(a,button)','min-height',width).at(-1)?.[0]).toBe('44px');
   expect(declarationsAt('./localDealVisual.css','.bz-mobile-compact','grid-template-columns',width).some(([v])=>String(v).includes('96px,34%'))).toBe(true);
   expect(declarationsAt('./townSavings.css','.real-savings-actions .bz-promo-code-row button','min-width',width).at(-1)?.[0]).toBe('60px');
 });
 it('does not apply the phone deal grid to the 760px tablet/desktop layout',()=>{
   expect(declarationsAt('./mainStreetApproved.css','.deal-flyer-main','grid-template-columns',760).at(-1)?.[0]).toBe('minmax(0,1fr)');
   expect(declarationsAt('./mainStreetApproved.css','.market.town-main-street>.bar','grid-template-areas',760).at(-1)?.[0]).toContain('brand town account');
   expect(declarationsAt('./mainStreetApproved.css','.deal-flyer-phone-terms','display',760).at(-1)?.[0]).toBe('none');
   expect(declarationsAt('./localDealVisual.css','.bz-mobile-compact','grid-template-columns',760)).toEqual([]);
 });
});
