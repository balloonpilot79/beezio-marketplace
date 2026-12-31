import { withDirectoryLocation, type DirectoryLocation } from './directoryLocation';

export const localFrontDoorOptions = [
  ['shop', 'Shop Local', '/marketplace?area=local&town_shop=1'],
  ['deals', 'Direct Deals', '/deals'],
  ['events', 'Events', '/events'],
  ['things', 'Things to Do', '/things-to-do'],
  ['directory', 'Business Directory', '/stores?scope=local'],
  ['services', 'Local Services', '/stores?group=services'],
  ['restaurants', 'Restaurants', '/stores?scope=local&directoryCategory=restaurants'],
  ['specials', 'Restaurant Specials', import.meta.env.VITE_BEEZIO_LOCAL_PICKUP === 'true' ? '/restaurant-specials' : '/stores?scope=local&directoryCategory=restaurants'],
  ['auto', 'Automotive', '/stores?group=automotive'],
  ['vehicles', 'Vehicles', '/vehicles'],
  ['property', 'Real Estate', '/real-estate'],
] as const;

function carryFrontDoorReferral(path: string, search: string) {
  const [route, query] = path.split('?');
  const current = new URLSearchParams(search);
  const params = new URLSearchParams(query);
  for (const key of ['ref', 'ambassador', 'recruit', 'influencer', 'ic']) {
    const value = current.get(key);
    if (value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) params.set(key, value);
  }
  return route + (params.size ? '?' + params : '');
}

export function localFrontDoorSignupPath(intent: 'community' | 'sell', area: DirectoryLocation | null, search = '') {
  return withDirectoryLocation(carryFrontDoorReferral('/signup?intent=' + intent, search), area);
}

export function localFrontDoorLinks(area: DirectoryLocation | null, search = '') {
  const areaPath = (path: string) => withDirectoryLocation(carryFrontDoorReferral(path, search), area);
  const choose = areaPath('/?changeLocation=1');
  return { choose, town: area?.city ? areaPath('/home') : choose, shop: areaPath(area?.city ? '/marketplace?area=local&town_shop=1' : '/marketplace') };
}

export function localFrontDoorCategoryPath(category: string, area: DirectoryLocation | null, search = '') {
  const option = localFrontDoorOptions.find(([id]) => id === category);
  if (!option) return null;
  const path = area?.city ? option[2] : '/?changeLocation=1&localNext=' + option[0];
  return withDirectoryLocation(carryFrontDoorReferral(path, search), area);
}

export function localFrontDoorScopePath(scope: 'local' | 'state' | 'nationwide', area: DirectoryLocation | null, search = '', query = '') {
  const params = new URLSearchParams({ area: scope });
  if (scope === 'local') params.set('town_shop', '1');
  if (query.trim()) params.set('q', query.trim());
  const path = carryFrontDoorReferral('/marketplace?' + params, search);
  return withDirectoryLocation(path, scope === 'nationwide' ? null : area);
}
