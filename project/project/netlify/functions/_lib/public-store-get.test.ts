import { afterEach, expect, it, vi } from 'vitest';
import { handler } from '../public-store-get';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('returns all public products on a large retailer storefront without exposing commission fields', async () => {
  vi.stubEnv('SUPABASE_URL', 'https://storefront.example.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fictional-key');
  const sellerId = '10000000-0000-4000-8000-000000000001';
  const products = Array.from({ length: 1_201 }, (_, index) => ({
    id: `retail-item-${index + 1}`,
    seller_id: sellerId,
    title: `Retail item ${index + 1}`,
    price: 30,
    affiliate_payout_amount: 1,
    status: 'active',
    is_active: true,
    stock_quantity: 1,
    created_at: '2026-11-30T00:00:00Z',
  }));
  const productOffsets: number[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const table = url.pathname.split('/').at(-1);
    if (table === 'store_settings') {
      return Response.json({ seller_id: sellerId, store_name: 'Fictional retail shop', subdomain: 'retail-fixture' });
    }
    if (table === 'profiles') {
      return Response.json({ id: sellerId, user_id: sellerId, full_name: 'Fictional retail shop' });
    }
    if (table === 'products') {
      const offset = Number(url.searchParams.get('offset') || 0);
      const limit = Number(url.searchParams.get('limit') || 1_000);
      productOffsets.push(offset);
      return Response.json(products.slice(offset, offset + limit));
    }
    const singleRow = ['storefronts', 'affiliate_store_settings'].includes(table || '');
    return Response.json(singleRow ? null : []);
  }));

  const response = await handler(
    { queryStringParameters: { store: 'retail-fixture' } } as unknown as Parameters<typeof handler>[0],
    {} as Parameters<typeof handler>[1],
    () => {},
  );
  if (!response) throw new Error('Missing storefront response');
  expect(response.statusCode).toBe(200);
  const catalog = JSON.parse(response.body || '').products;
  expect(catalog).toHaveLength(1_201);
  expect(new Set(catalog.map((product: { id: string }) => product.id)).size).toBe(1_201);
  expect(catalog[1_200]).toHaveProperty('title', 'Retail item 1201');
  expect(catalog[1_200]).not.toHaveProperty('affiliate_payout_amount');
  expect(productOffsets).toEqual([0, 500, 1000]);
});
