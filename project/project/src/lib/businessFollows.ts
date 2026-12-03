import { supabase } from './supabase';
import type { FollowTarget } from '../../shared/following';

const endpoint = '/.netlify/functions/business-follows';
export const notificationsChanged = 'beezio:notifications-changed';

export async function followingRequest<T>(
  action: string, params: Record<string, string> = {}, body?: object, signal?: AbortSignal, anonymous = false,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (!anonymous) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error('Sign in to manage your follows and notifications.');
    headers.Authorization = 'Bearer ' + data.session.access_token;
  }
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(endpoint + '?' + new URLSearchParams({ action, ...params }), {
    method: body ? 'POST' : 'GET', headers,
    body: body ? JSON.stringify(body) : undefined, signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Could not load Beezio notifications.');
  return result;
}

export function businessFollowsApi(target: FollowTarget, following?: boolean, signal?: AbortSignal) {
  return followingRequest<{ following: boolean }>('target', target, following === undefined ? undefined : { following }, signal);
}

export function followingVisitor() {
  try {
    const stored = localStorage.getItem('beezio-following-visitor');
    if (stored) return stored;
    const next = crypto.randomUUID();
    localStorage.setItem('beezio-following-visitor', next);
    return next;
  } catch {
    return null;
  }
}

export function trackFollowActivity(event: 'visit' | 'page' | 'share' | 'inquiry' | 'website' | 'listing' | 'discovery', details: Record<string, string> = {}) {
  const visitor = followingVisitor();
  if (!visitor) return;
  try {
    const key = 'bz-follow-' + event + '-' + Object.values(details).join('-');
    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(key) === today) return;
    // Store the visit day once; item-level deduplication lives in the database.
    if (event === 'visit') localStorage.setItem(key, today);
    else {
      if (sessionStorage.getItem(key) === today) return;
      sessionStorage.setItem(key, today);
    }
  } catch {
    // Storage restrictions should not block navigating the storefront.
  }
  void followingRequest('track', {}, { event, visitor, ...details }, undefined, true).catch(() => undefined);
}

export async function readFollowingNotice(key: string, open = false, push = false) {
  await followingRequest('read', {}, { key, open, push, visitor: open ? followingVisitor() : undefined });
  window.dispatchEvent(new Event(notificationsChanged));
}

const pushScript = '/beezio-push.js';

function asApplicationServerKey(value: string) {
  const input = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(input.padEnd(Math.ceil(input.length / 4) * 4, '=')), character => character.charCodeAt(0));
}

export const isAppleMobile = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const canReceivePush = () => window.isSecureContext && 'serviceWorker' in navigator &&
  'PushManager' in window && 'Notification' in window && (!isAppleMobile() || isInstalled());

async function readyPushWorker() {
  const registration = await navigator.serviceWorker.register(pushScript, { scope: '/', updateViaCache: 'none' });
  if (registration.active?.scriptURL.endsWith(pushScript)) return registration;
  const worker = registration.installing || registration.waiting;
  if (!worker) throw new Error('Could not start browser push.');
  return new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(false), 7000);
    function finish(success: boolean) {
      window.clearTimeout(timeout);
      worker!.removeEventListener('statechange', check);
      if (success) resolve(registration);
      else reject(new Error('Could not start browser push. Try again.'));
    }
    function check() {
      if (worker!.state === 'activated') finish(true);
      else if (worker!.state === 'redundant') finish(false);
    }
    worker.addEventListener('statechange', check);
    check();
  });
}

export async function enableFollowingPush(publicKey: string) {
  if (!canReceivePush()) throw new Error('This browser cannot receive Beezio push notifications.');
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') throw new Error('Enable notifications in your browser or device settings, then try again.');
  const registration = await readyPushWorker();
  const previous = await registration.pushManager.getSubscription();
  const subscription = previous || await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: asApplicationServerKey(publicKey),
  });
  const { keys } = subscription.toJSON();
  try {
    await followingRequest('push', {}, { endpoint: subscription.endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
  } catch (error) {
    if (!previous) await subscription.unsubscribe().catch(() => undefined);
    throw error;
  }
}

export async function removeFollowingPushDevice() {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  if (!registration || ![registration.active, registration.waiting].some(worker => worker?.scriptURL.endsWith(pushScript))) return;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await followingRequest('push', {}, { endpoint: subscription.endpoint, remove: true });
  } finally {
    await subscription.unsubscribe();
  }
}
