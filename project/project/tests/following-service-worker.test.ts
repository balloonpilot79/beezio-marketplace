import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it('shows a push message and opens only same-origin notification links', async () => {
  const messages = new Map<string, (data: object) => void>();
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  const waitUntil = vi.fn();
  runInNewContext(readFileSync('public/beezio-push.js','utf8'), {
    URL,
    self: {
      registration: { showNotification }, clients: { openWindow },
      location: { origin: 'https://beezio.co' },
      addEventListener: (type: string, run: (data: object) => void) => messages.set(type,run),
    },
  });
  messages.get('push')!({ data: { json: () => ({ title:'Tree care', path:'/product/test', id:'activity:1' }) }, waitUntil });
  expect(showNotification).toHaveBeenCalledWith('Tree care', expect.objectContaining({ tag:'activity:1' }));
  const close = vi.fn();
  const click = messages.get('notificationclick')!;
  click({ notification:{ close, data:{ path:'/product/test',id:'activity:1' } },waitUntil });
  expect(close).toHaveBeenCalled();
  expect(openWindow).toHaveBeenCalledWith('https://beezio.co/product/test?beezio_notice=activity%3A1');
  click({ notification:{ close, data:{ path:'//outside.example/test',id:'activity:1' } },waitUntil });
  expect(openWindow).toHaveBeenCalledTimes(1);
});
