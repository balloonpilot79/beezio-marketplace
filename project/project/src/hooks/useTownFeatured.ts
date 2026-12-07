import { useFeaturedBusinesses } from '../components/BusinessPromotions';
import type { PublicStore } from './usePublicStores';
import { useTownHomepageMedia } from './useTownHomepageMedia';
import { townHomepageBusinesses } from '../utils/townHomepageMedia';
import { withDirectoryLocation, type DirectoryLocation } from '../utils/directoryLocation';

export function useTownFeatured(location: DirectoryLocation | null, stores: PublicStore[]) {
  const media = useTownHomepageMedia(location);
  const selected = location?.city && media?.featured_business_owner_id
    ? townHomepageBusinesses(stores, location).find(store => store.businessOwnerId === media.featured_business_owner_id)
    : undefined;
  const placements = useFeaturedBusinesses(location, stores, null, true)
    .filter(({ store }) => store.businessOwnerId !== selected?.businessOwnerId)
    .map(({ store, path }) => ({ store, path: withDirectoryLocation(path, location) }));
  return selected?.storePath
    ? [{ store: selected, path: withDirectoryLocation(selected.storePath, location) }, ...placements.slice(0, 3)]
    : placements.slice(0, 4);
}
