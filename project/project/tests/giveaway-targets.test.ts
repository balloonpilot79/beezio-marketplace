import {describe,expect,it,vi} from 'vitest';
import {resolveGiveawayTarget} from '../netlify/functions/_giveawayTargets';
describe('giveaway verified public target resolution',()=>{
 const map=vi.fn(async()=>({market:'daytona-beach-fl',sourceId:'node-123',snapshot:{name:'Real shop',category:'retail',page:2}}));
 const stores=vi.fn(async()=>new Response(JSON.stringify({stores:[{slug:'real-store',storePath:'/store/real-store',name:'Real store',businessOwnerId:'owner',directory:{city:'Daytona Beach',state:'FL'}}]}),{status:200}));
 const deps={resolveClaimListing:map as any,fetch:stores as any};
 it('uses authoritative manifest title and URL rather than client supplied values',async()=>{
  const x=await resolveGiveawayTarget({market:'daytona-beach-fl',listing:'node-123',category:'retail',page:'2',title:'Fake',url:'https://evil.test'},deps);
  expect(x.title).toBe('Real shop');expect(x.url).toBe('https://beezio.co/directory/fl/daytona-beach/node-123?category=retail&page=2');
  expect(map).toHaveBeenCalledWith(expect.objectContaining({stable:'1'}));
 });
 it('rejects invalid map listing and spoofed city or path',async()=>{
  await expect(resolveGiveawayTarget({market:'daytona-beach-fl',listing:'../hack'},deps)).rejects.toThrow();
  await expect(resolveGiveawayTarget({market:'orlando-fl',listing:'node-123'},deps)).rejects.toThrow();
  await expect(resolveGiveawayTarget({market:'orlando-fl',store:'real-store'},deps)).rejects.toThrow();
  await expect(resolveGiveawayTarget({market:'daytona-beach-fl',store:'https://evil.test'},deps)).rejects.toThrow();
 });
 it('resolves genuine storefront only from public town source',async()=>{
  const x=await resolveGiveawayTarget({market:'daytona-beach-fl',store:'real-store',url:'https://evil.test'},deps);
  expect(x).toEqual({id:'store:real-store',title:'Real store',url:'https://beezio.co/store/real-store',market:'daytona-beach-fl'});
 });
});
