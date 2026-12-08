import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { directoryPriority } from './directoryLocation';
import { indexPromotionMarkets, promotionMarketsInRadius, promotionWindows } from './promotionMarkets';

const read = (path:string) => readFileSync(new URL('../../public/data/' + path,import.meta.url),'utf8');
const coordinates = new Map(read('us-zcta-2024.csv').trim().split('\n').map(row=>{
  const [zip,lat,long] = row.split(',');
  return [zip,[Number(lat),Number(long)] as const] as const;
}));
const fl = ['Orlando','Daytona Beach','Port Orange','Ormond Beach'];
const groups = Object.entries({FL:fl,IA:['Ottumwa'],KY:['Orlando']}).map(([state,names]) =>
  [state,names.map(name=>({ name, path:'/t/'+name }))] as [string,{name:string;path:string}[]]);
const markets = indexPromotionMarkets(groups,read('us-postal-cities.tsv')+'\n'+read('us-promotion-market-zips.tsv'),coordinates);
const byKey = (key:string)=>markets.find(town=>town.key===key)!;

describe('free geo promotion targets',()=>{
  it('finds the Florida town for ambiguous postal names without conflating states',()=>{
    expect(byKey('FL:orlando')).toMatchObject({city:'Orlando',state:'FL',zip:'32806'});
    expect(byKey('KY:orlando')).toMatchObject({state:'KY',zip:'40460'});
    expect(byKey('FL:daytonabeach')).toMatchObject({zip:'32114'});
  });

  it('finds nearby eligible towns without targeting arbitrary ZIPs or a distant city',()=>{
    const near=promotionMarketsInRadius(markets,'FL:daytonabeach',15).map(x=>x.town.key);
    expect(near).toEqual(expect.arrayContaining(['FL:daytonabeach','FL:portorange','FL:ormondbeach']));
    expect(near).not.toContain('FL:orlando');
    expect(promotionMarketsInRadius(markets,'missing',15)).toEqual([]);
    expect(promotionMarketsInRadius(markets,'FL:orlando',151)).toEqual([]);
  });

  it('schedules Daytona only when it is picked from Orlando, with exact town reads',()=>{
    const windows = promotionWindows([byKey('FL:daytonabeach')],Date.parse('2026-12-10T15:00:00Z'),2,86400000);
    expect(windows).toHaveLength(2);
    expect(windows.every(w=>w.city==='Daytona Beach' && w.state==='FL')).toBe(true);
    expect(directoryPriority(windows[0],{city:'Daytona Beach',state:'FL',zip:''},null).rank).toBe(0);
    expect(directoryPriority(windows[0],{city:'Orlando',state:'FL',zip:''},null).rank).not.toBe(0);
    expect(windows[0].ends_at).toBe(windows[1].starts_at);
  });

  it('enforces explicit selections, unique town IDs and the launch batch bound',()=>{
    const date=Date.parse('2026-12-10T15:00:00Z');
    const duplicate=byKey('FL:daytonabeach');
    expect(()=>promotionWindows([],date,1,86400000)).toThrow();
    expect(()=>promotionWindows([duplicate,duplicate],date,1,86400000)).toThrow();
    expect(()=>promotionWindows(markets,date,30,86400000)).toThrow();
  });
});
