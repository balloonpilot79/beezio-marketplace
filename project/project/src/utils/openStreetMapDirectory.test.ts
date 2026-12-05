import { describe, expect, it } from 'vitest';
import { publishedDirectoryMarket } from '../../shared/directoryPilot';
import { directoryPagesForCategory, mapBusinessesForCategory, removeKnownBusinesses, type MapBusiness, type MapPage } from './openStreetMapDirectory';

const mapBusiness = (id: string, name: string, line1?: string, phone?: string): MapBusiness => ({
  id, name, address: { line1 }, phone, category: 'restaurants', page: 1,
});

describe('integrated town directory', () => {
  it('keeps Beezio businesses ahead of matching imported names, addresses and phone numbers', () => {
    const duplicate = mapBusiness('node-1', 'Café & Deli, LLC', '50 N Main St');
    const changedName = mapBusiness('node-2', 'Cafe Downtown', '50 N Main Street', '+1 (641) 555-1234');
    const differentLocation = mapBusiness('node-3', 'Cafe and Deli', '90 N Main St');
    const native = [{ name: 'Cafe and Deli', address: '50 North Main Street, Ottumwa IA', phone: '6415551234' }];
    expect(removeKnownBusinesses([duplicate, changedName, differentLocation], native)).toEqual([differentLocation]);
    expect(native).toHaveLength(1);
  });

  it('skips repeated OSM objects and matching records while preserving different locations', () => {
    const first = mapBusiness('node-1', 'Local Cafe', '50 Main St');
    const otherLocation = mapBusiness('node-2', 'Local Cafe', '80 Main St');
    expect(removeKnownBusinesses([
      first, { ...first, category: 'retail' }, mapBusiness('way-1', 'Local Cafe LLC', '50 Main Street'), otherLocation,
    ], [])).toEqual([first, otherLocation]);
  });

  it('reads legacy accommodation cards without breaking their claim pointers', () => {
    const legacy: MapPage = { category: 'things-to-do', page: 2, url: 'legacy' };
    const townLodging: MapPage = { category: 'lodging', page: 1, url: 'native' };
    expect(directoryPagesForCategory([legacy], 'lodging')).toEqual([legacy]);
    expect(directoryPagesForCategory([legacy, townLodging], 'lodging')).toEqual([townLodging]);
    expect(directoryPagesForCategory([legacy, townLodging], 'things-to-do')).toEqual([legacy]);

    const motel: MapBusiness = { ...mapBusiness('node-1', 'Stardust Motel'), category: 'things-to-do', page: 2 };
    const theatre: MapBusiness = { ...mapBusiness('node-2', 'Hotel Theater'), category: 'things-to-do' };
    const hotel: MapBusiness = { ...mapBusiness('node-5', 'Hampton'), category: 'things-to-do' };
    const bar = mapBusiness('node-3', 'Alpine Inn');
    const exact: MapBusiness = { ...mapBusiness('node-4', 'The Pines'), category: 'lodging' };
    expect(mapBusinessesForCategory([motel, theatre, bar, exact, hotel], 'lodging')).toEqual([
      { ...motel, category: 'lodging', snapshotCategory: 'things-to-do' },
      exact,
      { ...hotel, category: 'lodging', snapshotCategory: 'things-to-do' },
    ]);
  });

  it('finds newly published markets when rollout is enabled', () => {
    expect(publishedDirectoryMarket({ city: 'Coeur d’Alene', state: 'ID' }, 'ottumwa-ia,*')).toBe('coeur-dalene-id');
  });

  it('enables imports only for configured, known cities', () => {
    const enabled = 'ottumwa-ia,daytona-beach-fl,fort-lauderdale-fl';
    expect(publishedDirectoryMarket({ city: 'Fort Lauderdale', state: 'FL' }, enabled)).toBe('fort-lauderdale-fl');
    expect(publishedDirectoryMarket({ city: 'Oskaloosa', state: 'IA' }, enabled)).toBeUndefined();
  });
});
