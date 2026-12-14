import { useEffect, useRef } from 'react';

type Town = { city: string; state: string };
type ListingKind = 'deal' | 'event' | 'product' | 'classified' | 'vehicle' | 'property' | 'service' | 'business';

function safeTown(town: Town | null | undefined) {
  const city = town?.city.trim();
  const state = town?.state.trim().toUpperCase();
  if (!city || city.length > 80 || !/^[\p{L}\p{M} .’'-]+$/u.test(city) || !state || !/^[A-Z]{2}$/.test(state)) return null;
  return { city, state };
}

function track(event: string, fields: Record<string, string>) {
  if (typeof window === 'undefined') return false;
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag !== 'function') return false;
  try {
    gtag('event', event, fields);
    return true;
  } catch {
    return false;
  }
}

export function useTownDiscoveryView(town: Town | null | undefined) {
  const previous = useRef('');
  const city = town?.city;
  const state = town?.state;
  useEffect(() => {
    const viewer = city && state ? safeTown({ city, state }) : null;
    if (!viewer) {
      previous.current = '';
      return;
    }
    const key = viewer.state + ':' + viewer.city.toLowerCase();
    if (key === previous.current) return;
    if (track('town_discovery_view', { viewer_town: viewer.city, viewer_state: viewer.state })) previous.current = key;
  }, [city, state]);
}

export function trackTownListingClick({ viewer, origin, kind, listingId }: {
  viewer: Town;
  origin: Town | null | undefined;
  kind: ListingKind;
  listingId: string;
}) {
  const area = safeTown(viewer);
  const source = safeTown(origin);
  if (!area || !/^[a-zA-Z0-9_-]{1,96}$/.test(listingId)) return;
  track('town_discovery_listing_click', {
    viewer_town: area.city,
    viewer_state: area.state,
    listing_kind: kind,
    listing_id: listingId,
    ...(source ? { listing_town: source.city, listing_state: source.state } : {}),
  });
}
