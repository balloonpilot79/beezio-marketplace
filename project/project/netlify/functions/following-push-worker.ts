import { timingSafeEqual } from 'node:crypto';
import type { Handler } from '@netlify/functions';
import webPush from 'web-push';
import { createSupabaseAdmin } from './_lib/supabase';
import { pushConfig, reply, supportedPushEndpoint, unwrap } from './_lib/following';

type Delivery = {
  subscription_id: string;
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  notice_key: string;
  title: string;
  path: string;
};

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed.' });
  const config = pushConfig();
  if (!config) return reply(503, { error: 'Browser push is disabled.' });
  const supplied = Buffer.from(event.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + config.workerSecret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return reply(401, { error: 'Unauthorized.' });

  const db = createSupabaseAdmin();
  try {
    const batch = await unwrap(db.rpc('following_push_claim', { batch_size: 100 })) as Delivery[];
    const results = await Promise.allSettled(batch.map(async delivery => {
      let status = 'failed';
      let expired = false;
      if (supportedPushEndpoint(delivery.endpoint) && delivery.path.startsWith('/') && !delivery.path.startsWith('//')) {
        // Keep the claim committed before sending so a timeout cannot resend the same notice.
        try {
          await webPush.sendNotification({
            endpoint: delivery.endpoint,
            keys: { p256dh: delivery.p256dh, auth: delivery.auth_secret },
          }, JSON.stringify({ title: delivery.title.slice(0, 150), path: delivery.path, id: delivery.notice_key }), {
            vapidDetails: { subject: 'https://beezio.co', publicKey: config.publicKey, privateKey: config.privateKey },
            TTL: 900,
            timeout: 5000,
          });
          status = 'sent';
        } catch (error) {
          const code = (error as { statusCode?: number }).statusCode;
          expired = code === 404 || code === 410;
        }
      }
      await unwrap(db.from('following_push_deliveries').update({ status })
        .eq('subscription_id', delivery.subscription_id).eq('notice_key', delivery.notice_key));
      if (expired) await unwrap(db.from('following_push_subscriptions').update({ active: false }).eq('id', delivery.subscription_id));
      return status;
    }));
    const sent = results.filter(result => result.status === 'fulfilled' && result.value === 'sent').length;
    return reply(200, { processed: results.length, sent, failed: results.length - sent });
  } catch {
    return reply(503, { error: 'Could not process browser notifications.' });
  }
};
