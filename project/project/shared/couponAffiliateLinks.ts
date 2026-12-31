import entries from './couponAffiliateLinks.json' with { type: 'json' };

type LinkRecord = {
  offerId: string; provider: 'viator' | 'expedia'; url: string; approvedForPublication: boolean; validUntil: string;
};
/** An optional second booking route; never replaces the merchant's real coupon. */
export function verifiedCouponAffiliateLink(offerId: string, now = Date.now(), records: unknown = entries): LinkRecord | null {
  if (!Array.isArray(records)) return null;
  for (const raw of records) {
    const entry = raw as Partial<LinkRecord>;
    if (!entry || entry.offerId !== offerId || entry.approvedForPublication !== true || !entry.validUntil || !Number.isFinite(Date.parse(entry.validUntil)) || Date.parse(entry.validUntil) <= now || !entry.url) continue;
    try {
      const url = new URL(entry.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
      const host = url.hostname.toLowerCase();
      const allowed = entry.provider === 'viator' ? ['viator.com','www.viator.com'] : entry.provider === 'expedia' ? ['expedia.com','www.expedia.com','hotels.com','www.hotels.com','vrbo.com','www.vrbo.com'] : [];
      if (!allowed.includes(host) || url.pathname === '/') continue;
      return entry as LinkRecord;
    } catch { /* invalid link: do not show */ }
  }
  return null;
}
