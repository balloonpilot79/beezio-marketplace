import type { Context } from '@netlify/functions';
import { readDirectoryLocation } from '../../src/utils/directoryLocation';

export default function shoppingArea(_request: Request, context: Context) {
  const geo = context.geo;
  const area = geo?.country?.code === 'US' && geo.city
    ? readDirectoryLocation(new URLSearchParams({
        city: geo.city,
        state: geo.subdivision?.code || geo.subdivision?.name || '',
        zip: geo.postalCode || '',
      }))
    : null;

  return Response.json(area, { headers: { 'Cache-Control': 'private, no-store' } });
}
