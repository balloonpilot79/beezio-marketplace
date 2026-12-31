import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import TownHomeShelf from './TownHomeShelf';
import TownPublishLinks from './TownPublishLinks';

const area = { city: 'Pigeon Forge', state: 'TN', zip: '' } as const;
describe('Daytona navigation and recruitment polish', () => {
  it('retains the approved local category destinations with recognizable decorative icons', () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/directory/tn/pigeon-forge?ref=ABC']}><TownHomeShelf area={area} independentDealsPath="/directory/tn/pigeon-forge/deals" directoryPath="/directory/tn/pigeon-forge?view=directory#businesses" /></MemoryRouter>);
    expect(html.match(/class="town-category-icon"/g)).toHaveLength(12);
    for (const label of ['Daily Deals','Local Businesses','Events','Homes','Cars','Local Services','Shop Local','Featured','Restaurants','Rentals','Lodging','Things to Do']) expect(html).toContain('>'+label+'</strong>');
    expect(html).toContain('/directory/tn/pigeon-forge/deals');
    expect(html).toContain('ref=ABC');
    expect(html).toContain('data-tone="services"');
  });
  it('keeps the homepage navigation focused on deals and Main Street commerce', () => {
    const html = renderToStaticMarkup(<MemoryRouter><TownHomeShelf area={area} mainStreetNav /></MemoryRouter>);
    const labels = ['Daily Deals','Featured Businesses','Shop Local','Local Stores','Restaurants','Local Guide'];
    let cursor = 0;
    for (const label of labels) {
      const next = html.indexOf('>' + label + '</strong>', cursor);
      expect(next).toBeGreaterThan(cursor);
      cursor = next;
    }
    for (const label of ['Cars','Homes','Rentals','Lodging','Discounts']) expect(html).not.toContain('>' + label + '</strong>');
  });
  it('keeps all additional publishing paths in a compact closed disclosure', () => {
    const html = renderToStaticMarkup(<MemoryRouter><TownPublishLinks area={area}/></MemoryRouter>);
    expect(html).toContain('<details class="town-publish-more"><summary>');
    expect(html).not.toContain('<details open');
    for (const path of ['/signup?intent=community','/business/promotions','/business/events','/business/listings?kind=property','/business/listings?kind=vehicle','/business/products/add']) expect(html).toContain(path);
  });
});
