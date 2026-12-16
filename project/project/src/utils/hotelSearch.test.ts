import { expect, it } from 'vitest';
import { hotelSearchUrl } from './hotelSearch.js';

it('routes all four Tennessee towns to their known Hotels.com destinations', () => {
  for (const [city, id] of [['Pigeon Forge','de1442700'],['Gatlinburg','de1427008'],['Sevierville','de1421197'],['Knoxville','de1644984']]) {
    expect(hotelSearchUrl(city, 'TN')).toMatch(new RegExp('^https://www\\.hotels\\.com/' + id + '/'));
  }
  const u = new URL(hotelSearchUrl('Knoxville', 'IA'));
  expect(u.searchParams.get('destination')).toBe('Knoxville, IA');
  expect(u.hostname).toBe('www.hotels.com');
});
