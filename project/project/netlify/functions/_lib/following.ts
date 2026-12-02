import { createHmac } from 'node:crypto';
import { createSupabaseAdmin } from './supabase';

export type FollowingDb = ReturnType<typeof createSupabaseAdmin>;

export const reply = (statusCode: number, payload: unknown) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' },
  body: JSON.stringify(payload),
});

export async function unwrap<T>(request: PromiseLike<{ data: T; error: unknown }>) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}

export function visitorKey(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(value)) return null;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHmac('sha256', secret).update('following-visitor:' + value).digest('hex') : null;
}

export function pushConfig() {
  const publicKey = process.env.BEEZIO_PUSH_PUBLIC_KEY?.trim();
  const privateKey = process.env.BEEZIO_PUSH_PRIVATE_KEY?.trim();
  const workerSecret = process.env.BEEZIO_PUSH_WORKER_SECRET?.trim();
  if (process.env.BEEZIO_PUSH_ENABLED !== 'true' || !decodePushKey(publicKey, 65) || !decodePushKey(privateKey, 32) || !workerSecret || workerSecret.length < 32) return null;
  return { publicKey, privateKey, workerSecret };
}

export function supportedPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 1024) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.pathname === '/') return false;
    return url.hostname === 'fcm.googleapis.com' ||
      url.hostname === 'updates.push.services.mozilla.com' ||
      url.hostname === 'web.push.apple.com' || url.hostname.endsWith('.push.apple.com') ||
      url.hostname === 'wns.windows.com' || url.hostname.endsWith('.notify.windows.com');
  } catch {
    return false;
  }
}

export function decodePushKey(value: unknown, length: number): value is string {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value) || value.length > 128) return false;
  const bytes = Buffer.from(value, 'base64url');
  return bytes.length === length && (length !== 65 || bytes[0] === 4);
}
