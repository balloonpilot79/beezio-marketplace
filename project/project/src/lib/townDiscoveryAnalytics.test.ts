import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackTownListingClick } from './townDiscoveryAnalytics';

afterEach(() => vi.unstubAllGlobals());

describe('town discovery analytics', () => {
  it('attributes a nearby click to the shopper town without relabeling the listing', () => {
    const gtag = vi.fn();
    vi.stubGlobal('window', { gtag });
    trackTownListingClick({
      viewer: { city: 'Deltona', state: 'FL' },
      origin: { city: 'Orange City', state: 'FL' },
      listingId: 'restaurant-1',
      kind: 'deal',
    });
    expect(gtag).toHaveBeenCalledExactlyOnceWith('event', 'town_discovery_listing_click', {
      viewer_town: 'Deltona', viewer_state: 'FL', listing_town: 'Orange City', listing_state: 'FL',
      listing_id: 'restaurant-1', listing_kind: 'deal',
    });
  });

  it('does not send personal-looking city fields, and keeps the link usable if analytics fails', () => {
    const gtag = vi.fn(() => { throw new Error('Unavailable'); });
    vi.stubGlobal('window', { gtag });
    expect(() => trackTownListingClick({
      viewer: { city: '123 Main St', state: 'FL' }, origin: null, listingId: 'valid', kind: 'deal',
    })).not.toThrow();
    expect(gtag).not.toHaveBeenCalled();
    expect(() => trackTownListingClick({
      viewer: { city: 'DeLand', state: 'FL' }, origin: null, listingId: 'valid', kind: 'deal',
    })).not.toThrow();
    expect(gtag).toHaveBeenCalledExactlyOnceWith('event', 'town_discovery_listing_click', {
      viewer_town: 'DeLand', viewer_state: 'FL', listing_id: 'valid', listing_kind: 'deal',
    });
  });
});
