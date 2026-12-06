import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { PublicActivity } from '../../shared/publicBusinessActivity';
import TownWeekendEvents, { requestedWeekendTown, townWeekendLink, weekendEvents } from './TownWeekendEvents';

const ottumwa = { city: 'Ottumwa', state: 'IA', zip: '52501' };
const daytona = { city: 'Daytona Beach', state: 'FL', zip: '' };
const now = Date.parse('2026-12-03T18:00:00Z'); // Thursday Central
function row(index: number, overrides: Partial<PublicActivity> = {}): PublicActivity {
  return {
    id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    owner_user_id: 'owner', title: `Local Event ${index}`, description: '',
    city: 'Ottumwa', state: 'IA', zip: '52501',
    starts_at: '2026-12-06T00:00:00Z', ends_at: '2026-12-06T03:00:00Z',
    ...overrides,
  };
}

describe('shareable resident weekend view', () => {
  it('locks the view to the explicit linked location, not stale session/device information', () => {
    const url = new URL(townWeekendLink(daytona.city, daytona.state), 'https://beezio.co');
    expect(url.pathname).toBe('/home');
    expect(url.hash).toBe('#town-weekend-events');
    expect(requestedWeekendTown(url.searchParams, daytona)).toEqual(daytona);
    expect(requestedWeekendTown(url.searchParams, ottumwa)).toBeNull();
    expect(requestedWeekendTown(new URLSearchParams('view=weekend'), daytona)).toBeNull();
  });

  it('shows only active, unique events for exactly that city and state during the local weekend', () => {
    const accepted = row(1);
    const lateSundayLocal = row(2, { starts_at: '2026-12-07T05:30:00Z', ends_at: '2026-12-07T06:30:00Z' });
    const mondayLocal = row(3, { starts_at: '2026-12-07T06:00:00Z', ends_at: '2026-12-07T08:00:00Z' });
    const outsideCityWithSameZip = row(4, { city: 'Other Town' });
    const otherState = row(5, { state: 'FL' });
    const demo = row(6, { city: 'Maple Junction', state: 'MN' });
    const stale = row(7, { starts_at: '2026-12-01T05:30:00Z', ends_at: '2026-12-01T06:30:00Z' });
    expect(weekendEvents([mondayLocal, otherState, accepted, accepted, stale, demo, lateSundayLocal, outsideCityWithSameZip], ottumwa, now))
      .toEqual([accepted, lateSundayLocal]);
  });

  it('keeps the actual weekend destination useful with no data without fabricating promos', () => {
    const html = renderToStaticMarkup(<StaticRouter location={townWeekendLink(daytona.city, daytona.state)}>
      <TownWeekendEvents town={daytona} result={{ rows: [], loading: false, failed: false }} />
    </StaticRouter>);
    expect(html).toContain('id="town-weekend-events"');
    expect(html).toContain('This weekend in Daytona Beach, FL');
    expect(html).toContain('No events are listed for this weekend yet.');
    expect(html).toContain('/events?city=Daytona+Beach&amp;state=FL');
    expect(html).not.toContain('<li>');
  });
});
