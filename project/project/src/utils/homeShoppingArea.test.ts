import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const index = readFileSync(new URL('../../public/data/us-postal-cities.tsv', import.meta.url), 'utf8');
const ottumwa = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const fetchCityIndex = async () => new Response(index);

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('shopping location input', () => {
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
