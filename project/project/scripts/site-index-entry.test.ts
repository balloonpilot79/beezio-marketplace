import { expect, it, vi } from 'vitest';
import storeSearch from '../netlify/edge-functions/store-search';
import { SEARCH_APP_ROUTES } from '../shared/searchMetadata';

it('reserves both Site Index URLs so they cannot be treated as a seller store', async () => {
  expect(SEARCH_APP_ROUTES.has('site-index')).toBe(true);
  const next = vi.fn(async () => new Response('App shell'));
  for (const path of ['/site-index', '/site-index/']) {
    await expect(storeSearch(new Request('https://beezio.co' + path), { next })).resolves.toBeUndefined();
  }
  expect(next).not.toHaveBeenCalled();
});
