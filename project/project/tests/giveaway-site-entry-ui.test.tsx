import {act,create,type ReactTestRenderer} from 'react-test-renderer';
import {describe,it,expect,vi,afterEach,beforeEach} from 'vitest';
const m=vi.hoisted(()=>({session:vi.fn(),copy:vi.fn(),fetch:vi.fn(),render:vi.fn(),reset:vi.fn(),remove:vi.fn()}));
vi.mock('../src/lib/supabase',()=>({supabase:{auth:{getSession:m.session}}}));
vi.mock('../src/utils/clipboard',()=>({copyTextToClipboard:m.copy}));
import LocalBusinessShare,{businessGiveawayShareLabel,businessGiveawayShareOpen} from '../src/components/LocalBusinessShare';
import GiveawayEntryPanel from '../src/components/GiveawayEntryPanel';
const target={id:'deal:orlando-fl:sushi-saint-bites',market:'orlando-fl',title:'Sushi Saint',url:'https://beezio.co/directory/fl/orlando/deals/sushi-saint-bites'};
const hint={market:'orlando-fl',deal:'sushi-saint-bites'};
const campaign={open:true,siteKey:'mock',campaign:{rules:'Exact rules unchanged',starts_at:'2026-12-18T12:24:29Z',ends_at:'2027-01-17T12:24:29Z',state:'scheduled'},selected:target,targets:[target]};
const button=(view:ReactTestRenderer,label:string)=>view.root.findAllByType('button').find(b=>b.children.includes(label))!;
const calls=()=>m.fetch.mock.calls.flatMap(c=>c[1]?.body?[JSON.parse(c[1].body)]:[]);
let count=0,accepted=true;
beforeEach(()=>{count=0;accepted=true;m.session.mockResolvedValue({data:{session:{access_token:'token'}}});m.copy.mockResolvedValue(true);m.render.mockReturnValue('widget');
 vi.stubGlobal('window',{turnstile:{render:m.render,reset:m.reset,remove:m.remove}});
 vi.stubGlobal('navigator',{share:vi.fn().mockResolvedValue(undefined)});
 vi.stubGlobal('fetch',m.fetch.mockImplementation(async(_url,opts)=>{
  const body=opts?.body?JSON.parse(opts.body):null;let data:any=campaign;
  if(body?.action==='mine')data={accepted,count};if(body?.action==='accept'){accepted=true;data={result:null};}
  if(body?.action==='prepare')data={permit:'A'.repeat(43),selected:target};if(body?.action==='complete'){count++;data={result:count};}
  return new Response(JSON.stringify(data));
 }));
});
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
describe('entry remains optional, explicit and on Beezio',()=>{
 it('ordinary sharing opens without any giveaway API calls; explicit entry panel offers equal free routes',async()=>{
  let view:ReactTestRenderer;await act(async()=>{view=create(<LocalBusinessShare target={{title:target.title,url:target.url,market:target.market,deal:true}}/>,{createNodeMock:e=>e.props['aria-label']==='Human verification'?{}:null});});
  expect(button(view!,'Share this so people can see it better')).toBeTruthy();
  await act(async()=>view!.root.findByProps({'aria-label':'Share Sushi Saint'}).props.onClick());
  expect(JSON.stringify(view!.toJSON())).toContain('No purchase, sharing, tagging or following required.');
  expect(m.fetch).not.toHaveBeenCalled();expect(m.session).not.toHaveBeenCalled();
  await act(async()=>button(view!,'Enter giveaway on Beezio').props.onClick());
  expect(calls()).toEqual([{action:'mine'}]);expect(button(view!,'Copy Beezio link & enter').props.disabled).toBe(true);
  expect(view!.root.findAllByProps({href:'/contact?topic=local-business'})).toHaveLength(0);
  expect(button(view!,'Enter free without sharing').props.disabled).toBe(true);
  await act(async()=>m.render.mock.calls[0][1].callback('human-proof'));
  await act(async()=>button(view!,'Copy Beezio link & enter').props.onClick());
  expect(m.copy).toHaveBeenCalledWith(target.url);expect(calls().map(x=>x.action)).toEqual(['mine','prepare','complete','mine']);
  expect(calls()[1]).toMatchObject({source:'share',target:target.id,targetHint:hint,challenge:'human-proof'});
  expect(calls()[2]).toMatchObject({completion:'copy_link'});expect(navigator.share).not.toHaveBeenCalled();
  expect(JSON.stringify(view!.toJSON())).toContain('One ticket recorded!');
  expect(JSON.stringify(view!.toJSON())).toContain('Your tickets: ');
  expect(JSON.stringify(view!.toJSON())).toContain("Congratulations! You're entered.");
  expect(view!.root.findAllByProps({href:'/contact?topic=local-business'})).toHaveLength(1);
  expect(JSON.stringify(view!.toJSON())).toContain('Suggestions do not earn tickets or affect your chances.');
  expect(button(view!,'Enter free without sharing').props.disabled).toBe(true);expect(m.reset).toHaveBeenCalled();
  await act(async()=>m.render.mock.calls[0][1].callback('fresh-proof'));
  await act(async()=>button(view!,'Enter free without sharing').props.onClick());
  expect(calls().find(x=>x.action==='prepare'&&x.source==='free_entry')).toMatchObject({target:'',challenge:'fresh-proof'});
  expect(calls().some(x=>x.completion==='free_entry')).toBe(true);
  expect(m.copy).toHaveBeenCalledTimes(1);
  await act(async()=>view!.unmount());
 });
 it('uses the existing business button to open verified entry, without creating a ticket on click',async()=>{
  vi.useFakeTimers({toFake:['Date']});
  try {
   vi.setSystemTime(new Date('2026-12-20T15:00:00Z'));
   const merchant={title:'Christian’s Ice Cream',url:'https://beezio.co/store/christiansicecream',market:'ottumwa-ia'};
   const selected={id:'store:christiansicecream',title:merchant.title,url:merchant.url,market:merchant.market};
   m.fetch.mockImplementation(async(_url,opts)=>{
    const body=opts?.body?JSON.parse(opts.body):null;
    if(body?.action==='mine')return new Response(JSON.stringify({accepted,count}));
    if(body?.action==='prepare')return new Response(JSON.stringify({permit:'A'.repeat(43),selected}));
    if(body?.action==='complete')return new Response(JSON.stringify({result:++count}));
    return new Response(JSON.stringify({...campaign,selected,targets:[selected]}));
   });
   let view:ReactTestRenderer;
   await act(async()=>{view=create(<LocalBusinessShare target={merchant}/>,{createNodeMock:e=>e.props['aria-label']==='Human verification'?{}:null});});
   const trigger=view!.root.findAllByType('button').filter(x=>x.props['aria-label']===businessGiveawayShareLabel+': '+merchant.title);
   expect(trigger).toHaveLength(1);
   expect(m.fetch).not.toHaveBeenCalled();
   await act(async()=>trigger[0].props.onClick());
   expect(calls()).toEqual([{action:'mine'}]);expect(m.copy).not.toHaveBeenCalled();
   expect(button(view!,'Enter giveaway on Beezio')).toBeFalsy();
   expect(button(view!,'Enter free without sharing')).toBeFalsy();
   await act(async()=>m.render.mock.calls[0][1].callback('human-proof'));
   await act(async()=>button(view!,'Copy Beezio link & enter').props.onClick());
   expect(m.copy).toHaveBeenCalledWith(merchant.url);
   expect(calls().filter(x=>x.action==='complete')).toEqual([{action:'complete',permit:'A'.repeat(43),completion:'copy_link'}]);
   expect(JSON.stringify(view!.toJSON())).toContain('One ticket recorded!');
   await act(async()=>view!.unmount());
  } finally {vi.useRealTimers();}
 });
 it('never applies the promotion wording to products, deals, events or after the cutoff',()=>{
  const t={title:'Cafe',url:'https://beezio.co/directory/ia/ottumwa/node-12?category=restaurants&page=1',market:'ottumwa-ia'};
  const now=Date.parse('2027-01-17T12:24:29.813Z');
  expect(businessGiveawayShareOpen(t,now-1)).toBe(true);
  expect(businessGiveawayShareOpen(t,now)).toBe(false);
  expect(businessGiveawayShareOpen({...t,deal:true},now-1)).toBe(false);
  expect(businessGiveawayShareOpen({...t,event:'event'},now-1)).toBe(false);
  expect(businessGiveawayShareOpen({...t,url:'https://beezio.co/product/11111111-1111-4111-8111-111111111111'},now-1)).toBe(false);
 });
 it('guest can use ordinary share and sees optional target-preserved sign-in, no ticket or form',async()=>{
  m.session.mockResolvedValue({data:{session:null}});let view:ReactTestRenderer;
  await act(async()=>{view=create(<GiveawayEntryPanel hint={hint} initialData={campaign}/>);});
  const sign=view!.root.findAllByType('a').find(a=>a.children.includes('Sign in with verified email to enter'))!;
  expect(new URL(sign.props.href,'https://beezio.co').searchParams.get('next')).toBe('/giveaways?market=orlando-fl&deal=sushi-saint-bites#giveaway-entry');
  expect(calls()).toEqual([]);expect(m.render).not.toHaveBeenCalled();expect(m.copy).not.toHaveBeenCalled();
  await act(async()=>view!.unmount());
 });
 it('requiring one-time current rule consent and failed clipboard never awards an entry',async()=>{
  accepted=false;let view:ReactTestRenderer;
  await act(async()=>{view=create(<GiveawayEntryPanel hint={hint} initialData={campaign}/>,{createNodeMock:e=>e.props['aria-label']==='Human verification'?{}:null});});
  expect(button(view!,'Accept rules once').props.disabled).toBe(true);expect(m.render).not.toHaveBeenCalled();
  const name=view!.root.findAllByType('input').find(n=>n.props.autoComplete==='name')!;
  const check=view!.root.findAllByType('input').filter(n=>n.props.type==='checkbox');
  await act(async()=>{name.props.onChange({target:{value:'Test name'}});check.forEach(n=>n.props.onChange({target:{checked:true}}));});
  await act(async()=>button(view!,'Accept rules once').props.onClick());
  expect(calls().find(x=>x.action==='accept')).toMatchObject({name:'Test name',eligible:true,acceptRules:true,rules:campaign.campaign.rules});
  await act(async()=>m.render.mock.calls[0][1].callback('human'));
  m.copy.mockResolvedValue(false);await act(async()=>button(view!,'Copy Beezio link & enter').props.onClick());
  expect(calls().some(x=>x.action==='prepare'||x.action==='complete')).toBe(false);
  expect(JSON.stringify(view!.toJSON())).toContain('No ticket recorded');
  expect(view!.root.findAllByProps({href:'/contact?topic=local-business'})).toHaveLength(0);
  await act(async()=>view!.unmount());
 });
});
