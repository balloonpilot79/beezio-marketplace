// These valid, dated offers are retained. Their prior representative image is
// not this venue/operator, so it must not appear as a promotional or share photo.
// Keep the former provenance in reviewedDealPhoto for audit and future review.
export const heldAttractionPhotoIds = [
  'west-des-moines-topgolf-daly-2027',
  'des-moines-sky-zone-annual-pass-2027',
  'grimes-k1-speed-eligible-id-discount',
  'key-west-fury-birthday-free',
  'new-smyrna-beach-marine-discovery-eco-tour',
  'new-smyrna-beach-marine-discovery-free-grounds',
  'fernandina-anchor-trolley-kids-eligible',
  'fernandina-egans-creek-free-trails',
  'mount-dora-rusty-anchor-under-six-free',
  'new-smyrna-addicted-charters-service-discount',
] as const;
// Review identified ten mismatches (two offers share the Marine Discovery Center).
const held = new Set<string>(heldAttractionPhotoIds);
export const isAttractionPhotoHeld = (id:string) => held.has(id);
export const moreAttractionOffersLabel = 'More verified attraction offers';
