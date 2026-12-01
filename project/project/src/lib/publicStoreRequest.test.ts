import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { requestPublicStore } from './publicStoreRequest';

const fetchMock = vi.fn();
beforeEach(() => { vi.useFakeTimers(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shares a public catalog request between route lookup and storefront mount', async () => {
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ ok: true, seller_id: 'seller' })));
  const prefetch = requestPublicStore('ice-cream');
  const mount = requestPublicStore('Ice-Cream');
  expect(mount).toBe(prefetch);
  expect(await mount).toMatchObject({ seller_id: 'seller' });
  expect(fetchMock).toHaveBeenCalledOnce();
});

it('lets the storefront retry a failed prefetch', async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, seller_id: 'seller' })));
  expect(await requestPublicStore('test-retry')).toBeNull();
  expect(await requestPublicStore('test-retry')).toMatchObject({ seller_id: 'seller' });
});
