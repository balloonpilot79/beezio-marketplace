import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const index = readFileSync(new URL('../../public/data/us-postal-cities.tsv', import.meta.url), 'utf8');
const ottumwa = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const fetchCityIndex = async () => new Response(index);

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe('shopping location input', () => {
  it('accepts a known coarse city estimate, not unknown, state-only, denied or timed-out estimates',async()=>{
    const project='https://jzciypbdqkuwrepbfipx.supabase.co';
    vi.stubEnv('VITE_SUPABASE_URL',project);
    const version='a'.repeat(24);
    const manifest={schema_version:1,market:{slug:'ottumwa-ia',name:'Ottumwa',state:'IA'},version,categories:{retail:{pages:[version+'/retail/1.json']}}};
    let geo:any={city:'Ottumwa',state:'IA',zip:'52501'};
    const fetcher=vi.fn(async (url:string)=>url==='/data/us-postal-cities.tsv'?fetchCityIndex():url.endsWith('/ottumwa-ia/manifest.json')?Response.json(manifest):url.includes('/manifest.json')?new Response(null,{status:404}):Response.json(geo));
    vi.stubGlobal('fetch',fetcher);
    const {loadApproximateShoppingArea,findShoppingAreas}=await import('./homeShoppingArea');
    expect(await loadApproximateShoppingArea(new AbortController().signal)).toEqual({city:'Ottumwa',state:'IA',zip:''});
    expect(await loadApproximateShoppingArea(new AbortController().signal)).toEqual({city:'Ottumwa',state:'IA',zip:''});
    expect(fetcher.mock.calls.filter(([url])=>url.endsWith('/ottumwa-ia/manifest.json'))).toHaveLength(1);
    for(const value of [{city:'NotARealTown',state:'IA'},{city:'Waite Park',state:'MN'},{state:'IA'},null]){
      geo=value;
      expect(await loadApproximateShoppingArea(new AbortController().signal)).toBeNull();
    }
    expect(fetcher.mock.calls.some(([url])=>url.endsWith('/waite-park-mn/manifest.json'))).toBe(true);
    expect(await findShoppingAreas('Waite Park, MN')).toMatchObject([{city:'Waite Park',state:'MN'}]);
    fetcher.mockResolvedValue(new Response(null,{status:503}));
    expect(await loadApproximateShoppingArea(new AbortController().signal)).toBeNull();
    const aborted=new AbortController();aborted.abort();
    expect(await loadApproximateShoppingArea(aborted.signal)).toBeNull();
    expect(fetcher.mock.calls.filter(([url])=>url==='/data/us-postal-cities.tsv')).toHaveLength(1);
  });
  it('handles manual device permission grant, denial and timeout without defaulting to Ottumwa',async()=>{
    vi.stubEnv('VITE_SUPABASE_URL','https://jzciypbdqkuwrepbfipx.supabase.co');
    const version='b'.repeat(24);
    const manifest={schema_version:1,market:{slug:'ottumwa-ia',name:'Ottumwa',state:'IA'},version,categories:{retail:{pages:[version+'/retail/1.json']}}};
    const fetcher=vi.fn(async(url:string)=>url.includes('us-zcta')?new Response('52501,40.98,-92.43\n00001,41.0,-91.0'):url==='/data/us-postal-cities.tsv'?fetchCityIndex():url.endsWith('/ottumwa-ia/manifest.json')?Response.json(manifest):new Response(null,{status:404}));
    vi.stubGlobal('fetch',fetcher);
    const {getDeviceShoppingArea}=await import('./homeShoppingArea');
    vi.stubGlobal('navigator',{geolocation:{getCurrentPosition:(success:any)=>success({coords:{latitude:40.98,longitude:-92.43}})}});
    expect(await getDeviceShoppingArea()).toEqual(ottumwa);
    expect(fetcher.mock.calls.every(([url])=>!url.includes('zippopotam'))).toBe(true);
    vi.stubGlobal('navigator',{geolocation:{getCurrentPosition:(success:any)=>success({coords:{latitude:41.0,longitude:-91.0}})}});
    expect(await getDeviceShoppingArea()).toBeNull();
    for(const code of [1,3]){
      vi.stubGlobal('navigator',{geolocation:{getCurrentPosition:(_success:any,fail:any)=>fail({code})}});
      await expect(getDeviceShoppingArea()).rejects.toMatchObject({code});
    }
    vi.stubGlobal('navigator',{});expect(await getDeviceShoppingArea()).toBeNull();
  });
  it('resolves a city name, typed state code or state name, and a ZIP to the same place', async () => {
    const fetcher = vi.fn(async (url: string) => url.endsWith('52501')
      ? new Response(JSON.stringify({ places: [{ 'place name': 'Ottumwa', 'state abbreviation': 'IA' }] }))
      : fetchCityIndex());
    vi.stubGlobal('fetch', fetcher);
    const { findShoppingAreas } = await import('./homeShoppingArea');
    for (const input of ['Ottumwa', '  oTTumWa ', 'Ottumwa, IA', 'Ottumwa Iowa', 'Ottumwa, Iowa', '52501', '52501-1234']) {
      expect(await findShoppingAreas(input)).toEqual([ottumwa]);
    }
    expect(fetcher.mock.calls.filter(([url]) => url === '/data/us-postal-cities.tsv')).toHaveLength(1);
  });

  it('shows distinct state choices for shared names and does not guess a ZIP in a multiple-ZIP city', async () => {
    vi.stubGlobal('fetch', vi.fn(fetchCityIndex));
    const { findShoppingAreas, resolveShoppingArea } = await import('./homeShoppingArea');
    const matches = await findShoppingAreas('Springfield');
    expect(matches).toEqual(expect.arrayContaining([
      { city: 'Springfield', state: 'IL', zip: '' },
      expect.objectContaining({ city: 'Springfield', state: 'MO' }),
    ]));
    expect(new Set(matches.map(match => match.state)).size).toBe(matches.length);
    expect(await resolveShoppingArea('Springfield')).toBeNull();
    expect(await resolveShoppingArea('New York')).toMatchObject({ city: 'New York', state: 'NY' });
    expect(await findShoppingAreas('NoSuchAnytown')).toEqual([]);
  });

  it('resolves Daytona shorthand to Daytona Beach without matching similarly named towns', async () => {
    vi.stubGlobal('fetch', vi.fn(fetchCityIndex));
    const { findShoppingAreas } = await import('./homeShoppingArea');
    const canonical = await findShoppingAreas('Daytona Beach');
    expect(canonical).toEqual([{ city: 'Daytona Beach', state: 'FL', zip: '' }]);
    for (const input of ['Daytona', '  DAYTONA ', 'Daytona, FL', 'Daytona FL', 'Daytona, Florida', 'Daytona Florida']) {
      expect(await findShoppingAreas(input)).toEqual(canonical);
    }
    expect(await findShoppingAreas('Daytona, IA')).toEqual([{ city: 'Daytona', state: 'IA', zip: '' }]);
  });

  it('keeps explicit town and state available if static city data cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
    const { findShoppingAreas } = await import('./homeShoppingArea');
    expect(await findShoppingAreas('Maple Junction, Minnesota')).toEqual([{ city: 'Maple Junction', state: 'MN', zip: '' }]);
    expect(await findShoppingAreas('Daytona')).toEqual([{ city: 'Daytona Beach', state: 'FL', zip: '' }]);
    expect(await findShoppingAreas('Ottumwa, ZZ')).toEqual([]);
    await expect(findShoppingAreas('Ottumwa')).rejects.toThrow('City lookup unavailable');
  });
});
