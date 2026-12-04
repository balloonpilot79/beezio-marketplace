import { describe, expect, it } from 'vitest';
import { publishedDirectoryMarket } from '../../shared/directoryPilot';
import { removeKnownBusinesses, type MapBusiness } from './openStreetMapDirectory';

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

  it('finds newly published markets when rollout is enabled', () => {
    expect(publishedDirectoryMarket({ city: 'Coeur d’Alene', state: 'ID' }, 'ottumwa-ia,*')).toBe('coeur-dalene-id');
  });

  it('enables imports only for configured, known cities', () => {
    const enabled = 'ottumwa-ia,daytona-beach-fl,fort-lauderdale-fl';
    expect(publishedDirectoryMarket({ city: 'Fort Lauderdale', state: 'FL' }, enabled)).toBe('fort-lauderdale-fl');
    expect(publishedDirectoryMarket({ city: 'Oskaloosa', state: 'IA' }, enabled)).toBeUndefined();
  });
});
