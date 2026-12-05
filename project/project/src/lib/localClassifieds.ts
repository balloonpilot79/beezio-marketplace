export const localClassifiedCategories = {
  help_wanted: 'Help Wanted',
  for_rent: 'Places for Rent',
  housing_wanted: 'Looking for a Place to Rent',
} as const;

export type LocalClassifiedCategory = keyof typeof localClassifiedCategories;

export type LocalClassifiedPost = {
  id: string;
  category: LocalClassifiedCategory;
  title: string;
  description: string;
  contact_url: string;
  created_at: string;
  expires_at: string | null;
};

export type ManagedLocalClassifiedPost = LocalClassifiedPost & {
  status: 'review' | 'approved' | 'rejected' | 'closed';
  city: string;
  state: string;
};

export function safeClassifiedLink(value: string) {
  if (!/^https:\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z][A-Za-z0-9-]*(?:[/?#][^\s\\]*)?$/.test(value) || value.length > 500) return '';
  try {
    const url = new URL(value);
    return !url.username && !url.password && url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

export function localClassifiedStatus(post: ManagedLocalClassifiedPost, now = Date.now()) {
  if (post.status === 'review') return 'Awaiting review';
  if (post.status === 'approved') return post.expires_at && Date.parse(post.expires_at) > now ? 'Published' : 'Expired';
  return post.status === 'closed' ? 'Closed' : 'Not approved';
}
