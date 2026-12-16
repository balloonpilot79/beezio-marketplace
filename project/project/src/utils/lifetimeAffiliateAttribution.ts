import { supabase } from '../lib/supabase';

const STORAGE_KEY = 'beezio_lifetime_affiliate_v1';
const PROVISIONAL_KEY = 'beezio_lifetime_provisional_v1';
type Candidate = { code: string; observedAt: number };
const CAPTURE_TTL_SECONDS = 60 * 24 * 60 * 60;
const receiptPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.([0-9]{10})\.[0-9a-f]{64}$/;
const codePattern = /^[A-Za-z0-9_-]{1,64}$/;
const attempted = new Set<string>();
let captureQueue: Promise<unknown> = Promise.resolve();

export function lifetimeAffiliateCode(params: URLSearchParams): string | null {
  // Explicit Share & Earn marker wins. Never import the old recruit field or
  // product-specific click IDs into permanent signup attribution.
  for (const key of ['ambassador', 'ref']) {
    const token = params.get(key)?.trim();
    if (token && codePattern.test(token)) return token;
  }
  return null;
}

export function receiptExpirySeconds(receipt: unknown, nowSeconds: number): number | null {
  const matches = typeof receipt === 'string' ? receiptPattern.exec(receipt) : null;
  if (!matches) return null;
  const issued = Number(matches[1]);
  // The issuer's clock decides; a little browser clock skew should not discard
  // a valid first touch that the server will still validate again on signup.
  const expires = issued + CAPTURE_TTL_SECONDS;
  return issued <= nowSeconds + 120 && expires > nowSeconds ? expires : null;
}

function browserCookie(): string {
  try {
    return document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(STORAGE_KEY + '='))?.slice(STORAGE_KEY.length + 1) || '';
  } catch {
    return '';
  }
}

function browserStorage(): string {
  try { return window.localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
}

function writeReceipt(receipt: string, expires: number, now: number) {
  try { window.localStorage.setItem(STORAGE_KEY, receipt); } catch { /* Cookie may still work. */ }
  try {
    document.cookie = STORAGE_KEY + '=' + receipt + '; Max-Age=' + (expires - now) +
      '; Path=/; SameSite=Lax' + (window.location.protocol === 'https:' ? '; Secure' : '');
  } catch { /* Browser may disable cookies. */ }
}

function savedReceipt(): string {
  const now = Math.floor(Date.now() / 1000);
  const choices = [browserCookie(), browserStorage()].flatMap(token => {
    const expires = receiptExpirySeconds(token, now);
    return expires ? [{ token, expires }] : [];
  }).sort((left, right) => left.expires - right.expires);
  const first = choices[0];
  if (!first) return '';
  if (choices.length !== 2 || choices[1].token !== first.token) writeReceipt(first.token, first.expires, now);
  return first.token;
}

export function isStaticTownReferralPath(path: string): boolean {
  return /^\/(?:directory\/[^/]+\/[^/]+(?:\/deals)?|towns\/[a-z0-9-]+)\/?$/i.test(path);
}

function readCandidates(now: number): Candidate[] {
  const sources: string[] = [];
  try { sources.push(window.localStorage.getItem(PROVISIONAL_KEY) || '[]'); } catch { /* Cookie may still work. */ }
  try {
    const entry = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(PROVISIONAL_KEY + '='));
    if (entry) sources.push(decodeURIComponent(entry.slice(PROVISIONAL_KEY.length + 1)));
  } catch { /* Invalid/disabled cookie. */ }
  const candidates = sources.flatMap(raw => {
    try {
      const values: unknown = JSON.parse(raw);
      if (!Array.isArray(values)) return [];
      return values.slice(0, 8).filter((item): item is Candidate =>
        typeof item?.code === 'string' && codePattern.test(item.code) && Number.isSafeInteger(item.observedAt) &&
        item.observedAt > now - CAPTURE_TTL_SECONDS && item.observedAt <= now + 120
      );
    } catch { return []; }
  }).sort((a, b) => a.observedAt - b.observedAt);
  const unique = new Map<string, Candidate>();
  for (const item of candidates) if (!unique.has(item.code.toLowerCase())) unique.set(item.code.toLowerCase(), item);
  return [...unique.values()].slice(0, 8);
}

function writeCandidates(items: Candidate[]) {
  const recent = items.slice(0, 8);
  const encoded = JSON.stringify(recent);
  try {
    if (recent.length) window.localStorage.setItem(PROVISIONAL_KEY, encoded);
    else window.localStorage.removeItem(PROVISIONAL_KEY);
  } catch { /* Cookie may still work. */ }
  try {
    const now = Math.floor(Date.now() / 1000);
    const maxAge = Math.max(0, Math.min(CAPTURE_TTL_SECONDS, recent.length
      ? Math.max(...recent.map(item => item.observedAt + CAPTURE_TTL_SECONDS - now)) : 0));
    document.cookie = PROVISIONAL_KEY + '=' + encodeURIComponent(encoded) + '; Max-Age=' + maxAge +
      '; Path=/; SameSite=Lax' + (window.location.protocol === 'https:' ? '; Secure' : '');
  } catch { /* Blocking browser storage must not block signup. */ }
}

export function captureLifetimeAffiliateFromUrl(forceValidate = false): Promise<unknown> {
  if (typeof window === 'undefined') return Promise.resolve();
  const code = lifetimeAffiliateCode(new URLSearchParams(window.location.search));
  const now = Math.floor(Date.now() / 1000);
  const candidates = readCandidates(now);
  if (code && !candidates.some(item => item.code.toLowerCase() === code.toLowerCase()) && candidates.length < 8) {
    candidates.push({ code, observedAt: now });
  }
  if (savedReceipt()) {
    writeCandidates([]);
    return captureQueue;
  }
  if (!forceValidate && isStaticTownReferralPath(window.location.pathname)) {
    if (candidates.length) writeCandidates(candidates);
    return captureQueue;
  }
  if (!candidates.length) return captureQueue;
  writeCandidates(candidates);
  // Process navigations in order, with a small overall request budget and no
  // Database API calls from the static directory route.
  captureQueue = captureQueue.catch(() => {}).then(async () => {
    const pending = [...candidates, ...readCandidates(Math.floor(Date.now() / 1000))];
    const unique = new Map<string, Candidate>();
    for (const item of pending.sort((a, b) => a.observedAt - b.observedAt)) {
      const key = item.code.toLowerCase();
      if (!unique.has(key)) unique.set(key, item);
    }
    const deadline = Date.now() + 1950;
    for (const [key, item] of unique) {
      if (savedReceipt()) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      if (attempted.has(key)) continue;
      if (attempted.size >= 128) attempted.clear();
      attempted.add(key);
      try {
        const { data, error } = await supabase.rpc('capture_lifetime_affiliate', { referral_code: item.code, observed_at: item.observedAt })
          .abortSignal(AbortSignal.timeout(remaining));
        if (error) {
          attempted.delete(key);
          break; // Do not skip an earlier valid candidate because of a network error.
        }
        const checkedAt = Math.floor(Date.now() / 1000);
        const expires = receiptExpirySeconds(data, checkedAt);
        if (expires && !savedReceipt()) {
          writeReceipt(data as string, expires, checkedAt);
          writeCandidates([]);
          break;
        }
        writeCandidates(readCandidates(checkedAt).filter(record => record.code.toLowerCase() !== key));
      } catch {
        attempted.delete(key);
        break;
      }
    }
  });
  return captureQueue;
}

export async function lifetimeAffiliateSignupReceipt(): Promise<string | undefined> {
  if (typeof window === 'undefined') return;
  const capture = captureLifetimeAffiliateFromUrl(true);
  // A pending lookup must not keep checkout/auth forms blocked indefinitely.
  await new Promise<void>(resolve => {
    const deadline = setTimeout(resolve, 2200);
    const done = () => { clearTimeout(deadline); resolve(); };
    void capture.then(done, done);
  });
  return savedReceipt() || undefined;
}
