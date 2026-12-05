import { isDirectoryMarket } from '../../shared/directoryPilot';
import { normalizeUsState } from './locationMatching';

export const spotlightKinds = ['deals', 'products', 'vehicles', 'properties'] as const;
export type SpotlightKind = typeof spotlightKinds[number];
export type SpotlightCard = {
  id: string;
  title: string;
  image?: string;
  price?: number;
  href: string;
  ends?: number;
};

const routeRoots: Record<SpotlightKind, string> = {
  products: '/product/', deals: '/deals/', vehicles: '/vehicles/', properties: '/real-estate/',
};
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const sourceId = /^(?:node|way|relation)-\d{1,20}$/;
const storePath = /^\/store\/[a-z0-9][a-z0-9-]{0,99}$/;
const HOUR_MS = 3_600_000;

function safeImage(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > 1000 || /[\\\s]/.test(input)) return;
  try {
    const value = new URL(input);
    if (value.protocol === 'https:' && !value.username && !value.password) return value.href;
  } catch { /* Omit invalid images. */ }
}
function timestamp(input: unknown) {
  return typeof input === 'string' && /(?:[+-]\d\d:\d\d|Z)$/.test(input) ? Date.parse(input) : NaN;
}

export function townDirectoryIdentity(stateParam: string | undefined, cityParam: string | undefined) {
  const state = stateParam?.length === 2 ? normalizeUsState(stateParam) : '';
  if (!state || !cityParam || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cityParam)) return;
  const market = cityParam + '-' + state.toLowerCase();
  if (!isDirectoryMarket(market)) return;
  return {
    state, market, city: cityParam.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
    path: '/directory/' + state.toLowerCase() + '/' + cityParam,
  };
}

export function readTownPowerhouseSpotlight(value: unknown, market: string, now = Date.now()) {
  const claims = new Map<string, string | null>();
  const rows: Record<SpotlightKind, SpotlightCard[]> = { products: [], deals: [], vehicles: [], properties: [] };
  if (typeof value !== 'object' || !value) return { claims, rows };
  const payload = value as Record<string, unknown>;
  if (payload.schema !== 1 || payload.market !== market) return { claims, rows };
  // An approved store remains a known claim even if the sale spotlight ages out.
  if (typeof payload.claims === 'object' && payload.claims !== null && !Array.isArray(payload.claims)) {
    Object.entries(payload.claims).slice(0, 500).forEach(([id, path]) => {
      if (sourceId.test(id)) claims.set(id, typeof path === 'string' && storePath.test(path) ? path : null);
    });
  }
  const expires = timestamp(payload.expires_at);
  if (!Number.isFinite(expires) || expires <= now || expires > now + 4 * HOUR_MS + 60_000) return { claims, rows };
  for (const kind of spotlightKinds) {
    const cards = payload[kind];
    if (!Array.isArray(cards)) continue;
    const seen = new Set<string>();
    rows[kind] = cards.slice(0, 3).flatMap(card => {
      if (!card || typeof card.id !== 'string' || !uuid.test(card.id) ||
        typeof card.title !== 'string' || !card.title.trim() || card.title.length > 160 || seen.has(card.id)) return [];
      const ends = timestamp(card.expires_at);
      if (kind !== 'products' && (!Number.isFinite(ends) || ends <= now)) return [];
      seen.add(card.id);
      return [{
        id: card.id, title: card.title, image: safeImage(card.image_url),
        href: routeRoots[kind] + card.id, ends: Number.isFinite(ends) ? ends : undefined,
        price: (kind === 'vehicles' || kind === 'properties') &&
          Number.isSafeInteger(card.price_cents) && card.price_cents > 0 && card.price_cents < 100_000_000_000 ? card.price_cents : undefined,
      }];
    });
  }
  return { claims, rows };
}
