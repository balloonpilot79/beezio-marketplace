import { currentDeal, inDealTown, tagLocalDeal, type LocalDealTag } from '../../shared/localDealTags';
import { matchesOfferArea } from '../../shared/marketplaceOffers';
import type { Activity } from '../hooks/useBusinessActivity';
import type { PublicStore } from '../hooks/usePublicStores';
import type { DirectoryLocation } from './directoryLocation';
import type { MarketplaceOffer } from './marketplaceOffers';

export function categorizedTownDeals(location: DirectoryLocation, activity: Activity[], offers: MarketplaceOffer[], stores: PublicStore[], now = Date.now()) {
  const businesses = new Map(stores.filter(store => store.businessOwnerId && store.directory && inDealTown(store.directory, location))
    .map(store => [store.businessOwnerId, store.directory?.category]));
  const nearby = offers.filter(offer => {
    const area = offer.fulfillment;
    if ('region' in area) return area.kind === 'shipping' && Boolean(area.region && inDealTown(area.region, location));
    if (!inDealTown({ city: area.city, state: area.state, zip: location.zip && area.zipCodes.includes(location.zip) ? location.zip : '' }, location)) return false;
    return matchesOfferArea(area, location, 'local') && currentDeal('startsAt' in area ? area.startsAt : undefined, 'endsAt' in area ? area.endsAt : undefined, now);
  });
  const products = new Map(nearby.map(offer => [offer.id, offer]));
  const posts = activity.filter(deal => !deal.event_type && inDealTown(deal, location) && currentDeal(deal.starts_at, deal.ends_at, now))
    .map(row => {
      const product = row.product_id ? products.get(row.product_id) : undefined;
      const tag = tagLocalDeal({ ...row, businessType: businesses.get(row.owner_user_id),
        productCategory: product?.category, fulfillmentKind: product?.fulfillment.kind });
      return { row, tag };
    });
  const represented = new Set(posts.map(({ row }) => row.product_id).filter(Boolean));
  return {
    posts,
    products: nearby.filter(offer => !represented.has(offer.id)).map(offer => ({
      offer, tag: tagLocalDeal({ ...offer, productCategory: offer.category, fulfillmentKind: offer.fulfillment.kind }),
    })),
  };
}

export function forLocalDealTag(data: ReturnType<typeof categorizedTownDeals>, tag: LocalDealTag) {
  return {
    posts: data.posts.filter(entry => entry.tag === tag).map(entry => entry.row),
    products: data.products.filter(entry => entry.tag === tag).map(entry => entry.offer),
  };
}
