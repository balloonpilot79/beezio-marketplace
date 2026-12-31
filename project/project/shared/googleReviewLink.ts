/** Owner-selected public Google Maps link. No fetching, copying or caching Google reviews. */
export function normalizeGoogleReviewLink(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 2048) return null;
  try {
    const url = new URL(input.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const path = url.pathname;
    if ((url.hostname === 'www.google.com' || url.hostname === 'google.com') &&
        (path === '/maps' || path.startsWith('/maps/') || path === '/maps?')) return url.href;
    if ((url.hostname === 'maps.app.goo.gl' || url.hostname === 'g.page') && path.length > 1) return url.href;
    return null;
  } catch { return null; }
}
export function readGoogleReviewLink(config: unknown): string | null {
  if (!config || typeof config !== 'object') return null;
  const settings = config as Record<string, unknown>;
  return settings.show_google_reviews === true ? normalizeGoogleReviewLink(settings.google_reviews_url) : null;
}
