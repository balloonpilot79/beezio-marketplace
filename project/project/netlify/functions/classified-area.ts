import type { Context } from '@netlify/functions';

const headers = { 'Cache-Control': 'public, max-age=86400', 'Netlify-CDN-Cache-Control': 'public, s-maxage=604800' };

export default async function area(request: Request, _context: Context) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const params = new URL(request.url).searchParams;
  const state = params.get('state') || '';
  const city = params.get('city') || '';
  const address = params.get('address')?.trim() || '';
  const zip = params.get('zip')?.trim() || '';
  const latitude = params.get('latitude');
  const longitude = params.get('longitude');
  let lat = latitude === null ? NaN : Number(latitude);
  let lon = longitude === null ? NaN : Number(longitude);
  if (!/^[A-Z]{2}$/.test(state) || city.length > 100 || address.length > 200 || (address && !/^\d{5}$/.test(zip))) return new Response(null, { status: 400 });

  try {
    if (address) {
      const addressApi = new URL('https://geocoding.geo.census.gov/geocoder/locations/address');
      addressApi.search = new URLSearchParams({
        street: address, city, state, zip, benchmark: 'Public_AR_Current', format: 'json',
      }).toString();
      const result = await fetch(addressApi, { signal: AbortSignal.timeout(3000) });
      if (!result.ok) return new Response(null, { status: 503 });
      const coordinates = (await result.json()).result?.addressMatches?.[0]?.coordinates;
      if (!coordinates) return Response.json(null, { headers });
      return Response.json({ lat: coordinates.y, lon: coordinates.x }, { headers });
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      if (!city) return Response.json(null, { headers });
      const zipLookup = await fetch(`https://api.zippopotam.us/us/${state}/${encodeURIComponent(city)}`, {
        signal: AbortSignal.timeout(2200),
      });
      if (!zipLookup.ok) return Response.json(null, { headers });
      const place = (await zipLookup.json()).places?.[0];
      lat = Number(place?.latitude);
      lon = Number(place?.longitude);
    }
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return new Response(null, { status: 400 });
    const census = new URL('https://geocoding.geo.census.gov/geocoder/geographies/coordinates');
    census.search = new URLSearchParams({ y: String(lat), x: String(lon),
      benchmark: 'Public_AR_Current', vintage: 'Current_Current', layers: 'Counties', format: 'json' }).toString();
    const result = await fetch(census, { signal: AbortSignal.timeout(2200) });
    const county = result.ok ? (await result.json()).result?.geographies?.Counties?.[0] : undefined;
    return Response.json({ lat, lon, county: county?.BASENAME || '' }, { headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}
