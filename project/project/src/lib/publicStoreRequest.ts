import { publicReviewRead } from '../utils/publicReviewRead';
type PublicStorePayload = {
  ok: boolean;
  seller_id?: string;
  storefront_id?: string | null;
  store_slug?: string;
  seller?: { full_name?: string; [key: string]: unknown };
  products?: any[];
  insurance_listings?: any[];
  custom_pages?: any[];
  collections?: any[];
  product_placements?: any[];
  review_summary?: { average?: number; count?: number };
};

const pending = new Map<string, Promise<PublicStorePayload | null>>();

export function requestPublicStore(lookup: string): Promise<PublicStorePayload | null> {
  const key = lookup.trim().toLowerCase();
  const existing = pending.get(key);
  if (existing) return existing;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  const request = fetch('/api/public/store/get?store=' + encodeURIComponent(key), publicReviewRead({ signal: controller.signal }))
    .then(async response => {
      if (!response.ok) return null;
      const payload = await response.json() as PublicStorePayload;
      return payload?.ok && payload.seller_id ? payload : null;
    })
    .catch(() => null)
    .finally(() => clearTimeout(timeout));
  pending.set(key, request);
  void request.then(payload => {
    if (!payload) pending.delete(key);
    else setTimeout(() => pending.delete(key), 3000);
  });
  return request;
}
