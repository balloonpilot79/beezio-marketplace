import { describe, expect, it, vi } from 'vitest';
import { publishedDirectoryMarket } from '../../shared/directoryPilot';
import { removeKnownBusinesses, decodeTownHighlights, readLegacyTownHighlights, readMapBusinesses, type MapBusiness, type MapPage } from './openStreetMapDirectory';

const mapBusiness = (id: string, name: string, line1?: string, phone?: string): MapBusiness => ({
  id, name, address: { line1 }, phone, category: 'restaurants', page: 1,
});

describe('integrated town directory', () => {
  it('keeps Beezio businesses ahead of matching imported names, addresses and phone numbers', () => {
    const duplicate = mapBusiness('node-1', 'Café & Deli, LLC', '50 N Main St');
    const changedName = mapBusiness('node-2', 'Cafe Downtown', '50 N Main Street', '+1 (641) 555-1234');
    const differentLocation = mapBusiness('node-3', 'Cafe and Deli', '90 N Main St');
    const native = [{ name: 'Cafe and Deli', address: '50 North Main Street, Ottumwa IA', phone: '6415551234' }];
    expect(removeKnownBusinesses([duplicate, changedName, differentLocation], native)).toEqual([differentLocation]);
    expect(native).toHaveLength(1);
  });

  it('skips repeated OSM objects and matching records while preserving different locations', () => {
    const first = mapBusiness('node-1', 'Local Cafe', '50 Main St');
    const otherLocation = mapBusiness('node-2', 'Local Cafe', '80 Main St');
    expect(removeKnownBusinesses([
      first, { ...first, category: 'retail' }, mapBusiness('way-1', 'Local Cafe LLC', '50 Main Street'), otherLocation,
    ], [])).toEqual([first, otherLocation]);
  });

  it('finds newly published markets when rollout is enabled', () => {
    expect(publishedDirectoryMarket({ city: 'Coeur d’Alene', state: 'ID' }, 'ottumwa-ia,*')).toBe('coeur-dalene-id');
  });

  it('enables imports only for configured, known cities', () => {
    const enabled = 'ottumwa-ia,daytona-beach-fl,fort-lauderdale-fl';
    expect(publishedDirectoryMarket({ city: 'Fort Lauderdale', state: 'FL' }, enabled)).toBe('fort-lauderdale-fl');
    expect(publishedDirectoryMarket({ city: 'Oskaloosa', state: 'IA' }, enabled)).toBeUndefined();
  });
});

it('accepts only matching versioned, town-scoped first-page highlights', () => {
  const row={...mapBusiness('node-1','Local Cafe'),address:{city:'Ottumwa',region:'IA'}};
  const payload={schema:1,market:'ottumwa-ia',version:'a'.repeat(24),rows:[row]};
  expect(decodeTownHighlights(payload,'ottumwa-ia','a'.repeat(24),'Ottumwa','IA')?.[0].id).toBe('node-1');
  expect(decodeTownHighlights(payload,'pella-ia','a'.repeat(24),'Pella','IA')).toBeUndefined();
  expect(decodeTownHighlights(payload,'ottumwa-ia','b'.repeat(24),'Ottumwa','IA')).toBeUndefined();
  expect(decodeTownHighlights({...payload,rows:[{...row,address:{city:'Pella',region:'IA'}}]},'ottumwa-ia','a'.repeat(24),'Ottumwa','IA')).toBeUndefined();
  expect(decodeTownHighlights({...payload,rows:[{...row,page:2}]},'ottumwa-ia','a'.repeat(24),'Ottumwa','IA')).toBeUndefined();
});

it('legacy snapshots request at most two immutable pages, cache successful reads, and reject other towns', async () => {
  const pages:MapPage[] = [
    {url:'https://example.test/legacy-retail-first',category:'retail',page:1},
    {url:'https://example.test/legacy-restaurants-first',category:'restaurants',page:1},
    {url:'https://example.test/legacy-restaurants-second',category:'restaurants',page:2},
    {url:'https://example.test/legacy-services-first',category:'services',page:1},
  ];
  const fetcher=vi.fn(async (url:string)=>new Response(JSON.stringify([
    {...mapBusiness(url.includes('retail')?'node-21':'node-22','Local business'),address:{city:'Ottumwa',region:'IA'}},
    {...mapBusiness('node-99','Another town'),address:{city:'Pella',region:'IA'}}
  ])));
  vi.stubGlobal('fetch',fetcher);
  try {
    const first=await readLegacyTownHighlights(pages,'Ottumwa','IA',new AbortController().signal);
    expect(first.map(row=>row.id)).toEqual(['node-21','node-22']);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map(([url])=>url)).toEqual(pages.slice(0,2).map(page=>page.url));
    expect(await readLegacyTownHighlights(pages,'Ottumwa','IA',new AbortController().signal)).toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(2);
  } finally { vi.unstubAllGlobals(); }
});


it('shares the quota-safe immutable browser cache between highlight and directory pages', async () => {
  const base='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/ottumwa-ia/'+'c'.repeat(24);
  const page:MapPage={url:base+'/retail/1.json',category:'retail',page:1};
  const reader=vi.fn(async (_url:string,_init?:RequestInit)=>Response.json([
    {id:'node-787878',name:'Real Shop',address:{city:'Ottumwa',region:'IA'}},
  ]));
  vi.stubGlobal('fetch',reader);
  vi.stubEnv('VITE_DIRECTORY_EDGE_PROXY_ENABLED','false');
  try {
    const signal=new AbortController().signal;
    expect((await readLegacyTownHighlights([page],'Ottumwa','IA',signal)).map(x=>x.id)).toEqual(['node-787878']);
    expect((await readMapBusinesses(page,signal)).map(x=>x.id)).toEqual(['node-787878']);
    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader.mock.calls[0][0]).toBe(page.url);
    expect(reader.mock.calls[0][1]).toMatchObject({credentials:'omit',redirect:'error'});
  } finally {vi.unstubAllGlobals();vi.unstubAllEnvs();}
});
