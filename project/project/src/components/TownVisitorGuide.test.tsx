import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import TownVisitorGuide, { visitorMarket } from './TownVisitorGuide';

describe('Tennessee visitor guides', () => {
  it('uses the exact Tennessee towns, not another city or state', () => {
    for (const city of ['Pigeon Forge', 'Gatlinburg', 'Sevierville', 'Knoxville']) {
      expect(visitorMarket({ city, state: 'TN' })?.stay).toMatch(/^https:/);
      expect(visitorMarket({ city, state: 'IA' })).toBeUndefined();
    }
    expect(visitorMarket({ city: 'constructor', state: 'TN' })).toBeUndefined();
  });
  it('shows a real photo, partner-free booking source and the upcoming Knoxville game', () => {
    const markup = renderToStaticMarkup(<MemoryRouter><TownVisitorGuide location={{ city: 'Knoxville', state: 'TN', zip: '' }}
      pathFor={path => path + '?city=Knoxville&state=TN'} now={Date.parse('2026-12-16T22:00:00Z')} /></MemoryRouter>);
    expect(markup).toContain('src="/tourism/sunsphere.webp"');
    expect(markup).toContain('visitknoxville.com/places-to-stay/hotels/');
    expect(markup).toContain('/things-to-do?city=Knoxville&amp;state=TN');
    expect(markup).toContain('utsports.com');
    expect(markup).toContain('Tennessee vs. Iowa');
  });
  it('does not promote the expired game or an offer past its review window', () => {
    const markup = renderToStaticMarkup(<MemoryRouter><TownVisitorGuide location={{ city: 'Knoxville', state: 'TN', zip: '' }}
      pathFor={path => path} now={Date.parse('2027-02-01T22:00:00Z')} /></MemoryRouter>);
    expect(markup).not.toContain('Tennessee vs. Iowa');
    expect(markup).not.toContain('See official offer');
  });
});
