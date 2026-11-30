import { describe, expect, it } from 'vitest';
import { directoryPriority, readDirectoryLocation, type ZipCoordinates } from './directoryLocation';

describe('directory geography', () => {
  const profile = { city: 'Ottumwa', state: 'Iowa', zip_code: '52501-1000' };
  const coordinates: ZipCoordinates = new Map([
    ['52501', [41.02, -92.42]], ['52556', [41.01, -91.96]], ['50309', [41.59, -93.62]],
  ]);
  const saved = readDirectoryLocation(new URLSearchParams(), profile);

  it('uses a saved location for regular visitors and honors an explicit shared area', () => {
    expect(saved).toEqual({ city: 'Ottumwa', state: 'IA', zip: '52501' });
    expect(readDirectoryLocation(new URLSearchParams('city=Des+Moines&state=IA'), profile))
      .toEqual({ city: 'Des Moines', state: 'IA', zip: '' });
    expect(readDirectoryLocation(new URLSearchParams('city=Ottumwa&state=IA'), profile)?.zip).toBe('52501');
  });

  it('prioritizes local, nearby, and statewide businesses in that order', () => {
    expect(directoryPriority({ city: 'Ottumwa', state: 'IA' }, saved, coordinates).rank).toBe(0);
    expect(directoryPriority({ city: 'Fairfield', state: 'IA', zip: '52556' }, saved, coordinates).rank).toBe(1);
    expect(directoryPriority({ city: 'Des Moines', state: 'IA', zip: '50309' }, saved, coordinates).rank).toBe(2);
    expect(directoryPriority({ city: 'Norfolk', state: 'NE' }, saved, coordinates).rank).toBe(3);
  });

  it('checks the service ZIP before treating an on-site provider as local', () => {
    expect(directoryPriority({ city: 'Fairfield', state: 'IA', serviceZips: '52556,52501' }, saved, coordinates).rank).toBe(0);
    expect(directoryPriority({ city: 'Ottumwa', state: 'IA', serviceZips: '52530' }, saved, coordinates).rank).toBe(3);
  });
});
