// Known expired merchant artwork is excluded from discovery without deleting the owner's file.
// Exact object path avoids suppressing a replacement banner merely because the store name matches.
const reviewedExpired = new Set([
  '/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/banner/1796092273318-lh5tq.jpg',
  '/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/logo/1796091441798-nhnwss.jpg',
  '/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/background/1796092453836-k5p0vr.jpg',
]);
export function isCurrentStoreBanner(value: string | null | undefined, expiresAt?: unknown, now = Date.now()): boolean {
  if (!value) return false;
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const end = Date.parse(expiresAt);
    if (!Number.isFinite(end) || end <= now) return false;
  }
  try {
    return !reviewedExpired.has(new URL(value, 'https://beezio.co').pathname);
  } catch { return false; }
}

// An explicitly time-limited item is hidden only while its original expired wording remains.
export function isCurrentStoreMenuItem(item: {id?: string; description?: string | null}): boolean {
  return !(item.id === 'f2829bd2-4051-40f0-985b-542eb8b00688' &&
    (item.description || '').includes('Available 11/21-12/05.'));
}
