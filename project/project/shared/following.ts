export const followingCategories = {
  products: 'New products',
  deals: 'Daily deals',
  specials: 'Restaurant specials',
  events: 'Upcoming events',
  services: 'New services',
  property: 'Real estate listings',
  vehicles: 'Vehicle listings',
  promotions: 'Special promotions',
  announcements: 'Business announcements',
  businesses: 'New businesses',
} as const;

export type FollowingCategory = keyof typeof followingCategories;
export const businessCategories = (Object.keys(followingCategories) as FollowingCategory[]).filter(key => key !== 'businesses');
export const communityCategories = (Object.keys(followingCategories) as FollowingCategory[]).filter(key => !['promotions', 'announcements'].includes(key));
export const followingStates = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
export const isFollowingSlug = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(value);

export function communityLocation(city: unknown, state: unknown) {
  if (typeof city !== 'string' || typeof state !== 'string') return null;
  const name = city.trim().replace(/\s+/g, ' ');
  const code = state.trim().toUpperCase();
  if (name.length > 80 || !/^[\p{L}\p{M}0-9 .’'&-]+$/u.test(name) || !/\p{L}/u.test(name) || !followingStates.includes(code)) return null;
  return { city: name, state: code, key: code + ':' + name.toLowerCase() };
}

export type FollowTarget = { store: string } | { listing: string; source?: 'product' | 'event' | 'promotion' } | { city: string; state: string };
export type FollowPreference = {
  disabled_categories: FollowingCategory[];
  cadence: 'instant' | 'daily' | 'weekly';
  internal_enabled: boolean;
  push_enabled: boolean;
  time_zone: string;
  quiet_start: string | null;
  quiet_end: string | null;
};
export type FollowRow = {
  seller_id?: string;
  community_key?: string;
  slug?: string;
  name: string;
  followed_at: string;
  disabled_categories: FollowingCategory[];
  muted: boolean;
};
export type FollowActivity = { id: number; title: string; category: FollowingCategory; path: string; published_at: string; community_key?: string };
export type FollowNotice = { notice_key: string; title: string; path: string; available_at: string; unread: boolean };

export const defaultFollowingPreference: FollowPreference = {
  disabled_categories: [], cadence: 'instant', internal_enabled: true, push_enabled: false,
  time_zone: 'America/Chicago', quiet_start: null, quiet_end: null,
};
