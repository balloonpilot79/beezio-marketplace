import type { PublicStore } from '../hooks/usePublicStores';
import { supabase } from '../lib/supabase';
import type { DirectoryLocation } from './directoryLocation';

export type TownHomepageMedia = {
  photo_url: string | null;
  photo_alt: string;
  featured_business_owner_id: string | null;
};

export const townCityKey = (city: string) => city.trim().replace(/\s+/g, ' ').toLowerCase();

export async function readTownHomepageMedia(town: DirectoryLocation, signal?: AbortSignal) {
  const request = supabase.from('town_homepage_media')
    .select('photo_url,photo_alt,featured_business_owner_id')
    .eq('state', town.state)
    .eq('city_key', townCityKey(town.city));
  const { data, error } = await (signal ? request.abortSignal(signal) : request).maybeSingle<TownHomepageMedia>();
  if (error) throw error;
  return data;
}

export function townHomepageBusinesses(stores: PublicStore[], town: DirectoryLocation | null) {
  if (!town?.city) return [];
  const cityKey = townCityKey(town.city);
  const businesses = new Map<string, PublicStore>();
  for (const store of stores) {
    if (store.storePath && store.businessOwnerId && store.directory?.state === town.state &&
      townCityKey(store.directory.city) === cityKey && !businesses.has(store.businessOwnerId)) {
      businesses.set(store.businessOwnerId, store);
    }
  }
  return [...businesses.values()];
}
