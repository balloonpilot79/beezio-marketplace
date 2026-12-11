import { describe, expect, it } from 'vitest';
import { pilotTowns, resolvePilotTown } from './pilotTowns';

describe('approved town feeds on home entry points', () => {
  it('maps every approved city name to the same feed used by its directory route', () => {
    for (const [slug, [city, state]] of Object.entries(pilotTowns)) {
      expect(resolvePilotTown(city, state)).toBe(slug);
    }
  });
  it('normalizes casing and whitespace without matching an unrelated town or state', () => {
    expect(resolvePilotTown('  DES   MOINES  ', 'IA')).toBe('des-moines');
    expect(resolvePilotTown('Daytona Beach', 'IA')).toBeUndefined();
    expect(resolvePilotTown('Fort Lauderdale', 'FL')).toBeUndefined();
    expect(resolvePilotTown(undefined, 'IA')).toBeUndefined();
  });
});
