// Capture once per page visit so products never jump while someone is browsing.
export const catalogRotationSlot = (now = Date.now()) => Math.floor(now / (60 * 60 * 1000));

// Every product reaches every position over a complete cycle. Sorting by ID
// first makes the cycle independent of API order, titles, prices, or seller size.
export function rotateCatalog<T extends { id: string }>(rows: readonly T[], slot: number): T[] {
  const ordered = [...rows].sort((a, b) => a.id.localeCompare(b.id));
  if (!ordered.length) return ordered;
  const start = ((slot % ordered.length) + ordered.length) % ordered.length;
  return [...ordered.slice(start), ...ordered.slice(0, start)];
}

const NEW_LISTING_MS = 48 * 60 * 60 * 1000;

type DiscoveryProduct = { id: string; seller_id?: string | null; created_at?: string | null };
export type DiscoveryVisit = { now: number; hour: number; seed: number; seen: ReadonlySet<string> };

export function isNewListing(product: DiscoveryProduct, now: number) {
  const age = now - Date.parse(product.created_at ?? '');
  return age >= 0 && age < NEW_LISTING_MS;
}

export function shuffleCatalog<T extends { id: string }>(rows: readonly T[], seed: number): T[] {
  const ordered = rotateCatalog(rows, 0);
  for (let i = ordered.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 0x100000000 * (i + 1));
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
  }
  return ordered;
}

// Alternate priority picks with the underlying rotation so older or previously
// seen inventory keeps getting a turn, even when fresh inventory is plentiful.
function blendPriority<T>(rows: readonly T[], priority: (row: T) => number, rotationFirst: boolean): T[] {
  const preferred = [...rows].sort((a, b) => priority(b) - priority(a));
  const picks = new Set<T>();
  let next = 0;
  for (const row of rows) {
    if (picks.has(row)) continue;
    if (rotationFirst) picks.add(row);
    while (next < preferred.length && picks.has(preferred[next])) next++;
    if (next < preferred.length) picks.add(preferred[next++]);
    picks.add(row);
  }
  return [...picks];
}

export function orderDiscoveryProducts<T extends DiscoveryProduct>(
  rows: readonly T[], visit: DiscoveryVisit, mode: 'hourly' | 'visit' = 'hourly',
): T[] {
  const priority = (product: T) => Number(isNewListing(product, visit.now)) * 2 + Number(!visit.seen.has(product.id));
  const groups = new Map<string, T[]>();
  for (const product of rows) {
    const key = product.seller_id || `product:${product.id}`;
    const group = groups.get(key);
    if (group) group.push(product);
    else groups.set(key, [product]);
  }

  const sellers = Array.from(groups, ([id, products]) => ({
    id,
    products: blendPriority(mode === 'visit'
      ? shuffleCatalog(products, visit.seed)
      : rotateCatalog(products, Math.floor(visit.hour / groups.size)), priority, mode === 'hourly'),
  }));
  const orderedSellers = mode === 'visit' ? shuffleCatalog(sellers, visit.seed) : rotateCatalog(sellers, visit.hour);
  const ordered: T[] = [];
  let round = orderedSellers;
  for (let index = 0; round.length; index++) {
    round = round.filter((seller) => index < seller.products.length);
    for (const seller of blendPriority(round, (entry) => priority(entry.products[index]), mode === 'hourly')) {
      ordered.push(seller.products[index]);
    }
  }
  return ordered;
}
