import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import TownDirectStays, { townDirectStays } from './TownDirectStays';

it('shows an actual photo card with the property’s direct site, not booking checkout', () => {
  const markup=renderToStaticMarkup(<TownDirectStays location={{city:'Pigeon Forge',state:'TN',zip:''}} />);
  expect(markup).toContain('https://innatchristmasplace.com/');
  expect(markup).toContain('alt="Exterior of the Inn at Christmas Place"');
  expect(markup).not.toMatch(/hotels\.com|\/checkout/);
});
it('does not invent photos or leak Knoxville Tennessee listings into Iowa', () => {
  expect(townDirectStays({city:'Sevierville',state:'TN'})).toEqual([]);
  expect(townDirectStays({city:'Knoxville',state:'IA'})).toEqual([]);
  expect(townDirectStays({city:'Knoxville',state:'TN'})).toHaveLength(1);
});
