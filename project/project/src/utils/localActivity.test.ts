import { describe, expect, it } from 'vitest';
import { getLocalActivity, publicActivityPhoto } from './localActivity';
import type { ZipCoordinates } from './directoryLocation';

const area = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const locations = [
  { city: 'Omaha', state: 'NE', zip: '68102' },
  { city: 'Des Moines', state: 'IA', zip: '50309' },
  { city: 'Fairfield', state: 'IA', zip: '52556' },
  { city: 'Ottumwa', state: 'IA', zip: '' },
];
const coordinates: ZipCoordinates = new Map([
  ['52501', [41.02, -92.42]], ['52556', [41.01, -91.96]], ['50309', [41.59, -93.62]],
]);

describe('business activity discovery', () => {
  it('puts local and nearby activity ahead of statewide activity even if it starts later', () => {
    expect(getLocalActivity(locations, area, coordinates, 10).map(row => row.city))
      .toEqual(['Ottumwa', 'Fairfield', 'Des Moines']);
    expect(getLocalActivity(locations, area, coordinates, 10, true).map(row => row.city))
      .toEqual(['Des Moines', 'Fairfield', 'Ottumwa']);
  });

  it('treats an explicitly selected ZIP as local without requiring coordinates', () => {
    expect(getLocalActivity(locations, { ...area, city: '', zip: '52556' }, null, 1)[0].city).toBe('Fairfield');
  });

  it('accepts web image URLs and rejects executable URLs', () => {
    expect(publicActivityPhoto('https://example.com/event.webp')).toBe('https://example.com/event.webp');
    expect(publicActivityPhoto('javascript:alert(1)')).toBeUndefined();
  });
});
