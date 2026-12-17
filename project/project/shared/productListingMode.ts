// Use the existing product metadata so there is no production migration or
// reinterpretation of legacy store_only items (which may still be buyable).
export const SHOWCASE_ONLY_TAG = 'beezio:showcase-only';

export function isShowcaseOnlyProduct(product: { tags?: unknown } | null | undefined): boolean {
  return Array.isArray(product?.tags) && product.tags.includes(SHOWCASE_ONLY_TAG);
}

export function listingModeTags(tags: readonly string[], showcaseOnly: boolean): string[] {
  return [...new Set([...tags.filter(tag => tag !== SHOWCASE_ONLY_TAG), ...(showcaseOnly ? [SHOWCASE_ONLY_TAG] : [])])];
}
