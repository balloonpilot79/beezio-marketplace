// Only an explicit, catalog-projected store slug can link to a merchant.
// Never infer a username from a display name or raw seller UUID.
export function publicProductStorePath(row: { storefront_slug?: unknown; business_page_slug?: unknown; local_listing_standalone?: unknown }) {
  if (row.local_listing_standalone === true) return null;
  const slug = [row.storefront_slug, row.business_page_slug].find(v => typeof v === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/i.test(v)) as string | undefined;
  return slug ? '/store/' + encodeURIComponent(slug) : null;
}
