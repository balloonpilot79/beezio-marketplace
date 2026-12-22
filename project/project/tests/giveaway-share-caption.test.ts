import {expect,it} from 'vitest';
import {giveawayShareCaption,nextGiveawayShareCaption,giveawayShareCaptionCount,businessShareCaption} from '../src/utils/giveawayShareCaption';
it('rotates ordinary messages without promoting the closed giveaway',()=>{
 const store=new Map<string,string>();const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>void store.set(k,v)};
 const texts=Array.from({length:giveawayShareCaptionCount+1},()=>nextGiveawayShareCaption('Local Store',storage));
 expect(new Set(texts.slice(0,-1)).size).toBe(giveawayShareCaptionCount);
 expect(texts.at(-1)).toBe(texts[0]);
 expect(texts.some(t=>t.includes('independently owned businesses'))).toBe(true);
 for(const text of texts){expect(text).toContain('Local Store');expect(text).not.toContain('/giveaways');expect(text).toContain('Shop Local, Sell Everywhere.');expect(text).not.toMatch(/\$10|\$15|guaranteed earnings/);}
});
it('works when browser storage is blocked',()=>{expect(nextGiveawayShareCaption('Local Store',{getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}})).toBe(giveawayShareCaption(0,'Local Store'))});

it('keeps ordinary business captions share-first without sweepstakes links',()=>{const caption=businessShareCaption(0,'Local Store');expect(caption).toContain('Shop Local, Sell Everywhere.');expect(caption).not.toContain('/giveaways');expect(caption).not.toContain('sharing or following required');});

it('protects all variants when a native share target appends the item URL without whitespace',()=>{
 const item='https://beezio.co/directory/fl/orlando/deals/sushi-saint-bites?bzshare=0&bzsv=5';
 for(let i=0;i<giveawayShareCaptionCount;i++){
  for(const caption of [giveawayShareCaption(i,'Sushi Saint'),businessShareCaption(i,'Sushi Saint')]){
   // Share APIs supply text and URL separately; consumer apps do not always
   // preserve the whitespace between these fields.
   const merged=caption+item;
   expect(merged).not.toContain('https://beezio.co/giveawayshttps://');
   expect(merged.match(/https?:\/\/[^\s]+/g)).toEqual([item]);
  }
 }
});
