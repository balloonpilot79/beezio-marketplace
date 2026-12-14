import { allowsProductDistribution } from '../../shared/marketplaceDistribution';
import { matchesOfferArea, type OfferFulfillment } from '../../shared/marketplaceOffers';
import { directoryDistanceMiles, loadDirectoryCoordinates, type DirectoryLocation, type ZipCoordinates } from './directoryLocation';

type Place = { city: string; state: string; zip?: string };
type Listing = { business_location?: Place; fulfillment?: OfferFulfillment; pickup_mode?: string | null; pickup_state?: string; pickup_zip?: string; local_listing_city?: string; distribution_scope?: unknown };
type Point = readonly [number, number];
const key = (p: Place) => p.state.trim().toUpperCase() + ':' + p.city.trim().toLowerCase();
export const marketplaceOrigin = (product: Listing): Place | undefined => {
  const offer = product.fulfillment;
  if (offer && !('region' in offer) && offer.kind !== 'service') {
    return { city: offer.city || '', state: offer.state || '', zip: offer.zipCodes[0] };
  }
  if (product.pickup_mode === 'pickup' || product.pickup_mode === 'both') {
    return { city: product.local_listing_city || '', state: product.pickup_state || '', zip: product.pickup_zip };
  }
  return product.business_location || (offer && 'region' in offer ? offer.region ?? undefined : undefined);
};

export function marketplaceEligible(product: Listing, area: DirectoryLocation | null) {
  const offer = product.fulfillment;
  const origin = marketplaceOrigin(product);
  const pickup = product.pickup_mode === 'pickup' || offer?.kind === 'pickup' || offer?.kind === 'restaurant';
  if (offer?.kind === 'service') return false;
  if (pickup) {
    return Boolean(area && allowsProductDistribution(product.distribution_scope, origin, area, 'local', true) &&
      (offer ? matchesOfferArea(offer, area, 'local') : origin && (
        (origin.zip && area.zip) ? origin.zip === area.zip : origin.city && key(origin) === key(area))));
  }
  return allowsProductDistribution(product.distribution_scope, origin, area, 'local') ||
    allowsProductDistribution(product.distribution_scope, origin, area, 'state') ||
    allowsProductDistribution(product.distribution_scope, origin, area, 'nationwide');
}

export type MarketplaceGeo = { zip: ZipCoordinates; cities: Map<string, Point> };
let cached: Promise<MarketplaceGeo> | undefined;
export function loadMarketplaceGeo() {
  return cached ??= loadDirectoryCoordinates().then(async zip => {
    const cities = new Map<string, Point>();
    try {
      const response = await fetch('/data/us-promotion-market-zips.tsv');
      if (response.ok) for (const row of (await response.text()).split(/\r?\n/)) {
        const [city, state, postal] = row.split('\t');
        const point = zip.get(postal);
        if (city && state && point) cities.set(key({ city, state }), point);
      }
    } catch { /* ZIP-based results still work. */ }
    return { zip, cities };
  }).catch(error => { cached = undefined; throw error; });
}

export function marketplacePoint(place: Place | null | undefined, geo: MarketplaceGeo | null) {
  return place && geo ? (place.zip && geo.zip.get(place.zip)) || geo.cities.get(key(place)) : undefined;
}

export function marketplaceProximity(origin: Place | undefined, viewer: DirectoryLocation | null, geo: MarketplaceGeo | null) {
  const sameTown = Boolean(origin && viewer && origin.state && origin.state === viewer.state &&
    ((origin.city && viewer.city && key(origin) === key(viewer)) || (origin.zip && origin.zip === viewer.zip)));
  const a = marketplacePoint(origin, geo), b = marketplacePoint(viewer, geo);
  const distance = sameTown ? 0 : a && b ? directoryDistanceMiles(a, b) : Infinity;
  const band = sameTown ? 0 : Number.isFinite(distance) ? 1 : origin?.state && origin.state === viewer?.state ? 2 : 3;
  const town = origin?.city && origin.state ? origin.city + ', ' + origin.state : '';
  const label = sameTown ? (town || viewer?.city || 'Your area') + ' · In your area' :
    Number.isFinite(distance) ? [town, 'About ' + Math.max(1, Math.round(distance)) + ' mi away'].filter(Boolean).join(' · ') : town;
  return { band, distance, label };
}
