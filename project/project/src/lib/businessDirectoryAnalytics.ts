import { normalizeStoreSlug } from '../utils/normalizeStoreSlug';

type BusinessDirectoryEvent =
  | 'directory_listing_open'
  | 'business_page_view';

export function trackBusinessDirectoryEvent(event: BusinessDirectoryEvent, slug: string) {
  if (typeof window === 'undefined') return;
  const businessSlug = normalizeStoreSlug(slug);
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(businessSlug)) return;
  const { gtag } = window as Window & { gtag?: (...args: unknown[]) => void };
  try {
    gtag?.('event', event, { business_slug: businessSlug });
  } catch {
    // Analytics should never interrupt viewing or calling a business.
  }
}
