import { describe, expect, it } from 'vitest';
import type { PublicStore } from '../hooks/usePublicStores';
import { getLocalRecreation, getNearbyRecreation, matchesRecreation } from './localRecreation';

const daytona = { city: 'Daytona Beach', state: 'FL', zip: '32114' };
const bowling: PublicStore = {
  slug: 'bowling', storePath: '/store/bowling', name: 'Bowling Center', image: null,
  directory: { enabled: true, category: 'Bowling and arcades', city: daytona.city, state: daytona.state, phone: '', hours: '10 AM–5 PM' },
};

describe('local recreation', () => {
  it('shows verified venue links only for their town', () => {
    expect(getLocalRecreation(daytona, []).map(place => place.name)).toContain('Daytona Lagoon');
    expect(getLocalRecreation({ ...daytona, city: 'Cedar Key' }, [])).toEqual([]);
    expect(getLocalRecreation({ ...daytona, state: 'IA' }, [])).toEqual([]);
  });

  it('filters adventure venues and keeps the parasailing operator in its actual town', () => {
    const adventure = getLocalRecreation(daytona, []).filter(place => matchesRecreation(place, 'adventure'));
    expect(adventure.map(place => place.name)).toEqual(['Daytona Lagoon']);
    expect(getNearbyRecreation(daytona, [])[0]).toMatchObject({ name: 'Daytona Beach Parasail', town: 'Ponce Inlet, FL' });
    const [gatorland] = getLocalRecreation({ city: 'Orlando', state: 'FL', zip: '32837' }, []);
    expect(matchesRecreation(gatorland, 'adventure')).toBe(true);
    expect(matchesRecreation(gatorland, 'attractions')).toBe(true);
  });

  it('shows local Beezio venues first, keeps their hours and passes the browsing location', () => {
    const duplicate = { ...bowling, slug: 'lagoon', name: 'Daytona Lagoon', storePath: '/store/lagoon' };
    const restaurant = { ...bowling, name: 'Restaurant', directory: { ...bowling.directory!, category: 'Restaurants' } };
    const places = getLocalRecreation(daytona, [duplicate, restaurant]);
    expect(places[0]).toMatchObject({
      name: 'Daytona Lagoon', path: '/store/lagoon?city=Daytona+Beach&state=FL&zip=32114', hours: '10 AM–5 PM',
    });
    expect(places.filter(place => place.name === 'Daytona Lagoon')).toHaveLength(1);
    expect(places.some(place => place.name === 'Restaurant')).toBe(false);
  });
});
