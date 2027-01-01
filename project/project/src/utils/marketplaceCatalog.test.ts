import { afterEach, describe, it, expect, vi } from 'vitest';
import { fetchMarketplaceCatalog } from './marketplaceCatalog';
afterEach(() => {vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('complete marketplace catalog', () => {
  it('includes products past 500, handles empty filtered pages and deduplicates', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const offset = Number(new URL(url, 'https://beezio.co').searchParams.get('offset'));
      const products = offset === 160 ? [] : Array.from({length: 160}, (_, i) => ({id: String(offset+i)}));
      return { ok: true, json: async () => ({ products, next_offset: offset < 640 ? offset + 160 : null }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const products = await fetchMarketplaceCatalog(new AbortController().signal);
    expect(products.some(p => p.id === '799')).toBe(true);
    expect(products.length).toBe(640);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
  it('rejects later page failures instead of silently hiding older products', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: !url.includes('offset=160'), status: 503,
      json: async () => ({products: [{id: 'first'}], next_offset: 160}),
    })));
    await expect(fetchMarketplaceCatalog(new AbortController().signal)).rejects.toThrow('503');
  });
  it('keeps anonymous preview catalog reads credential-free and preserves a legitimate empty response',async()=>{
    vi.stubEnv('VITE_RELEASE_PREVIEW','true');
    const fetchMock=vi.fn(async (_url:string,_opts:RequestInit)=>({ok:true,json:async()=>({products:[],next_offset:null})}));
    vi.stubGlobal('fetch',fetchMock);
    expect(await fetchMarketplaceCatalog(new AbortController().signal,'shopping')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({credentials:'omit'});
  });
  it('rejects a non-advancing cursor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ok: true, json: async () => ({products: [], next_offset: 0})})));
    await expect(fetchMarketplaceCatalog(new AbortController().signal)).rejects.toThrow('pagination');
  });
});
