import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { safePostAuthPath } from './storefrontScope';

const taggedKeys = new Set(['ref', 'affiliate', 'ambassador', 'uid', 'code', 'link', 'recruit', 'influencer', 'ic', 'promo']);
import { AFFILIATE_WORKSPACE } from './businessNavigation';

const privateAffiliatePath = /^\/affiliate\/(?:dashboard|products|sign-in)(?:[/?#]|$)/i;
const disallowedShareDestination = /^\/(?:api|\.netlify|auth|admin|business|dashboard|account|checkout|cart|signup)(?:[/?#]|$)/i;

export function publicShareIdentity(value: unknown): string {
  const id = typeof value === 'string' ? value.trim() : '';
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : '';
}

export function publicSharePath(path: string): string | null {
  const safePath = safePostAuthPath(path);
  if (!safePath || disallowedShareDestination.test(safePath) || privateAffiliatePath.test(safePath)) return null;
  try {
    const target = new URL(safePath, SEARCH_ORIGIN);
    if (target.origin !== SEARCH_ORIGIN || disallowedShareDestination.test(target.pathname)) return null;
    for (const key of Array.from(target.searchParams.keys())) {
      if (taggedKeys.has(key.toLowerCase())) target.searchParams.delete(key);
    }
    return target.pathname + target.search + target.hash;
  } catch {
    return null;
  }
}

export function shareAndEarnUrl(path: string, promoterId: string, includeAffiliate = false): string | null {
  const targetPath = publicSharePath(path);
  const id = publicShareIdentity(promoterId);
  if (!targetPath || !id) return null;
  const target = new URL(targetPath, SEARCH_ORIGIN);
  const query = new URLSearchParams({ ref: id, ambassador: id });
  if (includeAffiliate) query.set('uid', id);
  target.searchParams.forEach((value, key) => query.append(key, value));
  target.search = query.toString();
  return target.href;
}

export function shareAndEarnSignupUrl(path: string, signIn = false): string {
  const targetPath = publicSharePath(path) || '/';
  const params = new URLSearchParams(signIn ? { audience: 'business', next: targetPath } : { intent: 'earn', next: targetPath });
  return SEARCH_ORIGIN + (signIn ? '/auth/login?' : '/signup?') + params;
}

export function poweredByBeezioUrl(ownerId?: string): string {
  const id = publicShareIdentity(ownerId);
  const params = new URLSearchParams(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
    ? { ref: id, ambassador: id }
    : {});
  return SEARCH_ORIGIN + '/sell' + (params.size ? '?' + params : '');
}

export function signupContinuationPath(path: string) {
  return path === AFFILIATE_WORKSPACE ? AFFILIATE_WORKSPACE : publicSharePath(path);
}

const SIGNUP_SHARE_RETURN_KEY = 'beezio-signup-share-return:';
const SIGNUP_SHARE_RETURN_MS = 48 * 60 * 60 * 1000;

/** Make email confirmation work across browser tabs without changing its token or redirect URL. */
export function rememberSignupShareReturn(userId: string, path: string) {
  const id = publicShareIdentity(userId);
  const safe = signupContinuationPath(path);
  if (!id || !safe) return;
  try {
    globalThis.localStorage.setItem(SIGNUP_SHARE_RETURN_KEY + id, JSON.stringify({ path: safe, until: Date.now() + SIGNUP_SHARE_RETURN_MS }));
  } catch {
    // Private browsing or disabled storage: the verify page still has its own safe return URL.
  }
}

export function pendingSignupShareReturn(userId: string): string | null {
  const id = publicShareIdentity(userId);
  if (!id) return null;
  try {
    const item = JSON.parse(globalThis.localStorage.getItem(SIGNUP_SHARE_RETURN_KEY + id) || 'null');
    return typeof item?.path === 'string' && item.until > Date.now() ? signupContinuationPath(item.path) : null;
  } catch {
    return null;
  }
}

export function clearSignupShareReturn(userId: string) {
  const id = publicShareIdentity(userId);
  if (!id) return;
  try {
    globalThis.localStorage.removeItem(SIGNUP_SHARE_RETURN_KEY + id);
  } catch {
    // Storage is optional.
  }
}
