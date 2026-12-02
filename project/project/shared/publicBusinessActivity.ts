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
  event_type?: 'business' | 'community';
  product_id?: string | null;
  beezio_exclusive?: boolean;
};

const commonFields = 'id,owner_user_id,title,description,city,state,zip,starts_at,ends_at,image_url';
export const eventFields = commonFields + ',venue,event_type,classified_listing_id';
export const promotionFields = commonFields + ',product_id,beezio_exclusive';
export const isActivityId = (id: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
export const activityPath = (kind: ActivityKind, id: string) => `/${kind}/${encodeURIComponent(id)}`;
