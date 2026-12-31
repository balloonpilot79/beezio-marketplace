import {describe,it,expect,vi} from 'vitest';
import {resolveGiveawayEntryTarget} from '../netlify/functions/_giveawayEntryTargets';
import {giveawayShareHint,giveawayEntryHref,recordGiveawayEntry,GiveawayApiError} from '../src/utils/giveawayEntry';
const now=Date.parse('2026-12-18T20:00:00Z');
const id='12345678-1234-4123-8123-123456789012';
const permit='A'.repeat(43),token='same-verified-session';
describe('one authoritative Beezio site-native share link',()=>{
 it('preserves the actual business, event, deal and product context without accepting arbitrary URLs',()=>{
  expect(giveawayShareHint('https://beezio.co/directory/fl/orlando/deals/sushi-saint-bites?ref=x')).toEqual({market:'orlando-fl',deal:'sushi-saint-bites'});
  expect(giveawayShareHint('https://beezio.co/store/christiansicecream','ottumwa-ia')).toEqual({market:'ottumwa-ia',store:'christiansicecream'});
  expect(giveawayShareHint('https://beezio.co/directory/fl/tampa/events/boat-parade')).toEqual({market:'tampa-fl',event:'boat-parade'});
  expect(giveawayShareHint('https://beezio.co/store/merchant/product/'+id)).toEqual({product:id});
  expect(giveawayShareHint('https://evil.example/product/'+id)).toEqual({});
  expect(giveawayEntryHref({market:'orlando-fl',deal:'sushi-saint-bites'})).toBe('/giveaways?market=orlando-fl&deal=sushi-saint-bites#giveaway-entry');
 });
 it('resolves actual current editorial deal and event with server title, rejects wrong or expired locale',async()=>{
  const fetcher=vi.fn();
  const d=await resolveGiveawayEntryTarget({market:'orlando-fl',deal:'orlando-cold-stone-2027',url:'https://evil.test'},fetcher,now);
  expect(d.url).toBe('https://beezio.co/directory/fl/orlando/deals/orlando-cold-stone-2027');expect(d.title).toContain('Cold Stone');
  const e=await resolveGiveawayEntryTarget({market:'tampa-fl',event:'boat-parade'},fetcher,now);expect(e.url).toContain('/tampa/events/boat-parade');
  await expect(resolveGiveawayEntryTarget({market:'tampa-fl',deal:'orlando-cold-stone-2027'},fetcher,now)).rejects.toThrow();
  await expect(resolveGiveawayEntryTarget({market:'orlando-fl',deal:'orlando-cold-stone-2027'},fetcher,Date.parse('2027-05-02T00:00:00Z'))).rejects.toThrow();
  await expect(resolveGiveawayEntryTarget({market:'orlando-fl',store:'x',deal:'anything'},fetcher,now)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('validates published native events/deals and products through first-party public endpoints',async()=>{
  const fetcher=vi.fn(async(url:string)=>new Response(JSON.stringify(url.includes('public/product')?{ok:true,product:{id,title:'Real product'}}:{activity:{id,title:'Real event/deal',city:'Ottumwa',state:'IA',starts_at:'2026-12-18T12:00:00Z',ends_at:'2026-12-20T00:00:00Z'}})));
  expect((await resolveGiveawayEntryTarget({event:id},fetcher,now)).url).toBe('https://beezio.co/events/'+id);
  expect((await resolveGiveawayEntryTarget({market:'ottumwa-ia',deal:id},fetcher,now)).url).toBe('https://beezio.co/deals/'+id);
  expect((await resolveGiveawayEntryTarget({product:id},fetcher,now)).url).toBe('https://beezio.co/product/'+id);
  await expect(resolveGiveawayEntryTarget({market:'orlando-fl',event:id},fetcher,now)).rejects.toThrow();
  await expect(resolveGiveawayEntryTarget({product:id},vi.fn(async()=>new Response('{}',{status:404})),now)).rejects.toThrow();
 });
 it('uses existing permit and completion RPC with identical verified challenge and session for both methods',async()=>{
  const target={id:'deal:orlando-fl:sushi-saint-bites',market:'orlando-fl',title:'Sushi Saint',url:'https://beezio.co/directory/fl/orlando/deals/sushi-saint-bites'};
  const base={target,challenge:'actual-human-proof',token,hint:{market:'orlando-fl',deal:'sushi-saint-bites'},eventId:id};
  for(const source of ['share','free_entry'] as const){
   const call=vi.fn().mockResolvedValueOnce({permit}).mockResolvedValueOnce({result:42});
   expect(await recordGiveawayEntry({...base,source,call})).toBe(42);
   expect(call.mock.calls).toEqual([[{action:'prepare',eventId:id,source,target:source==='share'?target.id:'',challenge:base.challenge,targetHint:base.hint},token],[{action:'complete',permit,completion:source==='share'?'copy_link':'free_entry'},token]]);
  }
 });
 it('never starts an entry without verification, and repeats only the same permit after transport uncertainty',async()=>{
  const call=vi.fn().mockResolvedValueOnce({permit}).mockRejectedValueOnce(Error('timeout')).mockResolvedValueOnce({result:55});
  const base={source:'free_entry' as const,challenge:'human',token,hint:{},eventId:id,call};
  await expect(recordGiveawayEntry({...base,challenge:''})).rejects.toThrow();expect(call).not.toHaveBeenCalled();
  expect(await recordGiveawayEntry(base)).toBe(55);
  expect(call.mock.calls[2]).toEqual(call.mock.calls[1]);
  const reject=vi.fn().mockResolvedValueOnce({permit}).mockRejectedValueOnce(new GiveawayApiError('Cooldown',409)).mockResolvedValueOnce({ok:true});
  await expect(recordGiveawayEntry({...base,call:reject})).rejects.toThrow('Cooldown');expect(reject.mock.calls[2]).toEqual([{action:'cancel',permit},token]);
 });
});
