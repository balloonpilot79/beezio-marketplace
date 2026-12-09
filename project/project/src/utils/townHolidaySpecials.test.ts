import { describe, expect, it } from 'vitest';
import feed from '../../public/data/local-specials.json';
import { findTownSpecial, selectTownSpecials } from './townSpecials';
const snapshot = Date.parse('2026-12-09T03:00:00Z');
describe('2026 holiday editorial batch', () => {
  it.each(['Daytona Beach','Orlando','Fort Lauderdale'])('features two official holiday offers in %s first', city => {
    const { active } = selectTownSpecials(feed, {city,state:'FL'}, snapshot);
    expect(active.slice(0,2)).toHaveLength(2);
    for (const row of active.slice(0,2)) {
      expect(row.campaign).toBe('holiday');
      expect(new URL(row.sourceUrl).protocol).toBe('https:');
      expect(new URL(row.sourceUrl).hostname).not.toBe('beezio.co');
      expect(findTownSpecial(feed, {city,state:'FL'}, row.id, row.ends)).toBeUndefined();
      expect(findTownSpecial(feed, {city,state:'GA'}, row.id, snapshot)).toBeUndefined();
    }
  });
});
