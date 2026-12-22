export const eventCategories = {
  concert: 'Concert', festival: 'Festival', fair: 'Fair', show: 'Show', other: 'Other event',
} as const;
export type EventCategory = keyof typeof eventCategories;

export type ActivityKind = 'deals' | 'events';

export type PublicActivity = {
  id: string;
  owner_user_id: string;
  title: string;
  description: string;
  city: string;
  state: string;
  zip: string;
  starts_at: string;
  ends_at: string;
  image_url?: string | null;
  venue?: string;
  classified_listing_id?: string | null;
  event_url?: string | null;
  event_category?: EventCategory | null;
  event_type?: 'business' | 'community';
  product_id?: string | null;
  placement?: 'daily_deal' | 'featured';
  directory_spotlight_eligible?: boolean;
  chamber_home_town_only?: boolean;
  beezio_exclusive?: boolean;
};

const commonFields = 'id,owner_user_id,title,description,city,state,zip,starts_at,ends_at,image_url';
export const eventFields = commonFields + ',venue,event_type,classified_listing_id,event_category,event_url';
export const promotionFields = commonFields + ',product_id,beezio_exclusive';
export const isActivityId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export const activityPath = (kind: ActivityKind, id: string) => `/${kind}/${encodeURIComponent(id)}`;
