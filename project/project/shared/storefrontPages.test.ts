import { describe, expect, it, vi } from 'vitest';
import { readStorefrontPages } from './storefrontPages';

describe('storefront catalog pages', () => {
  it('reads the entire catalog past 200 items and the database page size', async () => {
    const catalog = Array.from({ length: 1_207 }, (_, index) => ({ id: `product-${index + 1}` }));
    const read = vi.fn(async (first: number, last: number) => ({
      data: catalog.slice(first, last + 1),
      error: null,
    }));

    expect(await readStorefrontPages(read)).toEqual({ data: catalog, error: null });
    expect(read.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499]]);
  });

  it('returns a late error instead of silently serving an incomplete catalog', async () => {
    const error = { message: 'Failed to fetch the next page' };
    const read = vi.fn(async (first: number) => first === 0
      ? { data: Array.from({ length: 500 }, (_, index) => ({ id: index })), error: null }
      : { data: null, error });

    expect(await readStorefrontPages(read)).toEqual({ data: null, error });
  });
});
