import React from 'react';
import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import TownGiveawayBanner,{giveawayLink,giveawayMarket} from './TownGiveawayBanner';
describe('local giveaway discovery entry links',()=>{
 it('preserves town and permitted attribution, excludes arbitrary target values',()=>{
  const area={city:'Pigeon Forge',state:'TN',zip:''};
  expect(giveawayLink(area,'?ref=ABC&bad=xxx&listing=bad',true)).toBe('/giveaways?market=pigeon-forge-tn&ref=ABC#giveaway-entry');
  expect(giveawayLink(null,'?ref=not%20valid',true)).toBe('/giveaways#giveaway-entry');
  expect(giveawayMarket({city:'Granville County',state:'NC',zip:''})).toBe('granville-county-nc');
 });
 it('keeps a clear free entry path, without saying a share is mandatory',()=>{
  const html=renderToStaticMarkup(<MemoryRouter><TownGiveawayBanner area={{city:'Ottumwa',state:'IA',zip:''}}/></MemoryRouter>);
  expect(html).toContain('market=ottumwa-ia#giveaway-entry');expect(html).toContain('Enter free');expect(html).not.toContain('Share to enter');
 });
});
