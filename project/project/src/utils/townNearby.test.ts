import { describe, expect, it } from 'vitest';
import { nearbyEditorial, rankTownRows } from './townNearby';
import type { MarketplaceGeo } from './marketplaceNearby';

const location = { city: 'Deltona', state: 'FL', zip: '32725' };
const geo: MarketplaceGeo = { zip: new Map([['32725', [28.9, -81.25]]]), cities: new Map([
  ['FL:deltona', [28.9,-81.25]], ['FL:orange city',[28.95,-81.3]],
  ['FL:orlando',[28.54,-81.38]], ['FL:daytona beach',[29.21,-81.02]], ['GA:savannah',[32.08,-81.09]],
]) };
const on = Date.parse('2026-12-17T20:00:00Z');
describe('town discovery', () => {
  it('ranks town first, then nearest known statewide, then wider and unknown', () => {
    const places = [{city:'Savannah',state:'GA'}, {city:'Orlando',state:'FL'}, {city:'Orange City',state:'FL'}, location, undefined];
    expect(rankTownRows(places, x=>x, location, geo).map(x=>x.origin?.city))
      .toEqual(['Deltona','Orange City','Orlando','Savannah',undefined]);
  });
  it('shows current offers from both commuting cities without calling them Deltona deals', () => {
    const offers = nearbyEditorial(location, geo, on, 'localDeals');
    expect(offers.map(x=>x.origin?.city).sort()).toEqual(['Daytona Beach','Orlando']);
    expect(offers.every(x=>x.scope === 1 && /mi away/.test(x.proximity.label))).toBe(true);
    expect(offers.flatMap(x=>x.row.content?.localDeals.map(deal=>deal.id))).not.toContain('history-free-day');
  });
  it('does not suggest far-away in-person specials as nearby', () => {
    expect(nearbyEditorial({city:'Savannah',state:'GA',zip:''}, geo, on, 'localDeals')).toEqual([]);
  });
});
