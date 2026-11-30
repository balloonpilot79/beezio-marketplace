type ShopperGeo = {
  city?: string;
  country?: { code?: string };
  subdivision?: { code?: string };
  postalCode?: string;
};

export default function shopperArea(request: Request, { geo }: { geo: ShopperGeo }) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers });
  const state = geo?.subdivision?.code?.replace(/^US-/, '');
  const area = geo?.country?.code === 'US' && state && /^[A-Z]{2}$/.test(state)
    ? { state, city: geo.city || '', zip: /^\d{5}$/.test(geo.postalCode || '') ? geo.postalCode : '' }
    : null;
  return Response.json({ area }, { headers });
}

export const config = { path: '/api/public/shopper-area' };
