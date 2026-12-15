import { describe, expect, it } from 'vitest';
import { orlandoOfficialPicks } from './orlandoOfficialPicks.js';
describe('Orlando editorial links', () => {
 const now = Date.parse('2026-12-15T21:54:00Z');
 it('shows links to actual providers with no checkout and never leaks Orlando inventory into another town', () => {
  const groups = orlandoOfficialPicks('orlando', now);
  expect(groups.filter(group => group.listing).flatMap(group => group.items)).toHaveLength(3);
  expect(groups.some(group => group.color === 'venues')).toBe(true);
  expect(groups.every(group => group.items.every(({url}) => /^https:\/\/(www\.)?(pulte|compass|hollerhonda|leugardens)\.(com|org)\//.test(url)))).toBe(true);
  expect(orlandoOfficialPicks('des-moines', now)).toEqual([]);
 });
 it('retires dated inventory pending a fresh verification', () => {
  expect(orlandoOfficialPicks('orlando', Date.parse('2026-12-20T00:00:00Z')).some(group => group.listing)).toBe(false);
 });
});
