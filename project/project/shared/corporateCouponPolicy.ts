import brands from './corporateCouponBrands.json' with { type: 'json' };
// Only explicitly reviewed national/regional brands and destination anchors are
// externally sourced. Local merchants remain eligible for their own native posts.
const approved = new Set(brands);
export function corporateCouponName(value: unknown) {
  return typeof value==='string' ? value.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[’']/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim() : '';
}
export function isCorporateCouponMerchant(value: unknown) { return approved.has(corporateCouponName(value)); }
export function corporateCouponFeed(input: unknown) {
  const feed=input as {version?: number;offers?: Array<{merchant?: unknown}>}|undefined;
  if(feed?.version!==1||!Array.isArray(feed.offers))return input;
  return {...feed,offers:feed.offers.filter(row=>isCorporateCouponMerchant(row?.merchant))};
}
