import {describe,it,expect,vi} from 'vitest';
import {resolveEventShareTarget} from '../netlify/functions/_eventShareTarget';
const id='12345678-1234-4123-8123-123456789012';
const now=Date.parse('2026-12-18T19:40:00Z');
describe('event sharing uses current public event data',()=>{
 it('checks a published native event against the actual town',async()=>{
  const f=vi.fn(async()=>new Response(JSON.stringify({activity:{id,title:'Jingle Bell Bash',city:'Ottumwa',state:'IA',ends_at:'2026-12-19T01:30:00Z'}})));
  expect(await resolveEventShareTarget({market:'ottumwa-ia',event:id,title:'spoof'},f as any,now)).toEqual({id:'event:'+id,title:'Jingle Bell Bash',market:'ottumwa-ia',url:'https://beezio.co/events/'+id});
  await expect(resolveEventShareTarget({market:'daytona-beach-fl',event:id},f as any,now)).rejects.toThrow();
  await expect(resolveEventShareTarget({market:'ottumwa-ia',event:id},f as any,now+86400000)).rejects.toThrow();
 });
 it('checks reviewed event and rejects mismatched or invented events',async()=>{
  const f=vi.fn();
  expect(await resolveEventShareTarget({market:'daytona-beach-fl',event:'nyes-main-street'},f as any,now)).toMatchObject({id:'event:daytona-beach-fl:nyes-main-street',market:'daytona-beach-fl'});
  await expect(resolveEventShareTarget({market:'ottumwa-ia',event:'nyes-main-street'},f as any,now)).rejects.toThrow();
  await expect(resolveEventShareTarget({market:'daytona-beach-fl',event:'made-up'},f as any,now)).rejects.toThrow();
  expect(f).not.toHaveBeenCalled();
 });
});
