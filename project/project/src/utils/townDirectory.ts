import type { OfferFulfillment } from '../../shared/marketplaceOffers';
import type { DirectoryLocation } from './directoryLocation';

export const townDirectoryGroups = {
  services: 'Local Services',
  automotive: 'Automotive',
} as const;

export type TownDirectoryGroup = keyof typeof townDirectoryGroups;

const serviceTypes = {
  tree: /\b(?:tree[ -]?(?:care|service|trim\w*|removal)|arborist\w*|stump grinding)\b/i,
  lawn: /\b(?:lawn|mow\w*|landscap\w*|yard care)\b/i,
  snow: /\b(?:snow[ -]?(?:removal|plow\w*|shovel\w*|clear\w*)|sidewalk clearing|de[ -]?icing)\b/i,
  cleaning: /\b(?:cleaners?|cleaning|janitorial|housekeeping)\b/i,
  handyman: /\b(?:handy(?:man|men)|contractors?|home (?:improvements?|repair|maintenance)|plumb\w*|electrician\w*|hvac)\b/i,
};

const autoPattern = /\b(?:automotive|(?:auto|car|truck|vehicle) (?:repair|services?|maintenance|detailing|body)|auto ?body|mechanics?|oil changes?|tires?|towing|collision repair|detailing)\b/i;
const otherService = /\b(?:local services?|personal services?|professional services?|home services?|pet (?:care|grooming)|catering|lessons|consulting|moving services?)\b/i;

export const townServiceFilters = {
  tree: 'Tree trimming & removal',
  lawn: 'Lawn mowing',
  snow: 'Snow & sidewalk clearing',
  cleaning: 'Cleaning',
  handyman: 'Handyman',
} as const;

export function matchesTownDirectory(group: TownDirectoryGroup, text: string, filter: string | null) {
  if (group === 'automotive') return autoPattern.test(text);
  if (filter && Object.hasOwn(serviceTypes, filter)) return serviceTypes[filter as keyof typeof serviceTypes].test(text);
  return Object.values(serviceTypes).some(pattern => pattern.test(text)) || otherService.test(text);
}

export function isTownRetailProduct(product: {
  storefront_slug?: string | null;
  local_seller_type?: string | null;
  fulfillment?: OfferFulfillment;
  business_location?: Pick<DirectoryLocation, 'city' | 'state'>;
  track_inventory?: boolean;
  stock_quantity?: number | null;
  total_inventory?: number | null;
  in_stock?: boolean;
}, area: DirectoryLocation | null) {
  const stock = product.stock_quantity ?? product.total_inventory;
  const unavailable = product.track_inventory !== false && (stock == null ? product.in_stock === false : stock <= 0);
  return Boolean(!unavailable && area?.city && product.storefront_slug && product.local_seller_type === 'business' &&
    product.fulfillment && ['shipping', 'pickup', 'both'].includes(product.fulfillment.kind) &&
    product.business_location?.state === area.state &&
    product.business_location.city.trim().toLowerCase() === area.city.trim().toLowerCase());
}
