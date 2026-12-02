import { localNewsletterEnabled } from './_lib/newsletter-config';
import type { Handler } from '@netlify/functions';
import { createHash } from 'node:crypto';
import { isActivityId } from '../../shared/publicBusinessActivity';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { getAuthedUser } from './_lib/auth';
import { sendTransactionalEmail } from './_lib/email';
import { createSupabaseAdmin } from './_lib/supabase';

const reply = (statusCode: number, payload: unknown) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  body: JSON.stringify(payload),
});

const cleanEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = (email: string) => email.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email);
const validZip = (zip: unknown): zip is string => typeof zip === 'string' && /^\d{5}$/.test(zip);

export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed.' });
  const action = event.queryStringParameters?.action;
  if (event.httpMethod === 'GET' && action === 'status') {
    return reply(200, { sending: localNewsletterEnabled() });
  }
  if (event.httpMethod === 'GET' && action !== 'account') return reply(405, { error: 'Method not allowed.' });

  try {
    const oneClick = event.httpMethod === 'POST' && action === 'unsubscribe'
      && new URLSearchParams(event.body || '').get('List-Unsubscribe') === 'One-Click';
    let body: { email?: unknown; zip?: unknown; subscribed?: unknown; token?: unknown } = {};
    if (event.httpMethod === 'POST' && !oneClick) {
      try { body = JSON.parse(event.body || '{}') || {}; }
      catch { return reply(400, { error: 'Invalid request.' }); }
    }
    if (!localNewsletterEnabled() && (action === 'subscribe' || action === 'confirm' || (action === 'account' && body.subscribed === true))) {
      return reply(403, { error: 'The local newsletter is paused.' });
    }
    const db = createSupabaseAdmin();

    if (action === 'account') {
      const auth = event.headers.authorization || event.headers.Authorization;
      if (!auth) return reply(401, { error: 'Sign in to manage your newsletter.' });
      const { user } = await getAuthedUser(auth);
      const email = cleanEmail(user?.email);
      if (!user?.email_confirmed_at || !validEmail(email)) return reply(401, { error: 'Sign in with your verified email.' });

      if (event.httpMethod === 'GET') {
        const { data, error } = await db.from('local_newsletter_subscriptions')
          .select('zip,confirmed_at,unsubscribed_at').eq('email', email).maybeSingle();
        if (error) throw error;
        return reply(200, { zip: data?.zip || '', subscribed: Boolean(data?.confirmed_at && !data.unsubscribed_at) });
      }
      if (body.subscribed === false) {
        const { error } = await db.from('local_newsletter_subscriptions')
          .update({ unsubscribed_at: new Date().toISOString(), confirmation_token: null, pending_zip: null })
          .eq('email', email);
        if (error) throw error;
        return reply(200, { subscribed: false });
      }
      if (body.subscribed !== true || !validZip(body.zip)) return reply(400, { error: 'Enter your five-digit ZIP code.' });
      const { error } = await db.from('local_newsletter_subscriptions').upsert({
        email, user_id: user.id, zip: body.zip, confirmed_at: new Date().toISOString(),
        unsubscribed_at: null, confirmation_token: null, pending_zip: null,
      }, { onConflict: 'email' });
      if (error) throw error;
      return reply(200, { subscribed: true, zip: body.zip });
    }

    if (action === 'subscribe') {
      const email = cleanEmail(body.email);
      if (!validEmail(email) || !validZip(body.zip)) return reply(400, { error: 'Enter a valid email and five-digit ZIP code.' });
      const ip = event.headers['x-nf-client-connection-ip'] || 'unknown';
      const scope = createHash('sha256').update('local-newsletter:' + ip).digest('hex');
      const { data: token, error } = await db.rpc('request_guest_local_newsletter', { p_email: email, p_zip: body.zip, p_scope: scope });
      if (error) throw error;
      if (token) {
        const url = SEARCH_ORIGIN + '/newsletter#confirm=' + token;
        let sent = false;
        try {
          const result = await sendTransactionalEmail({
            to: email, subject: 'Confirm your Beezio local newsletter',
            html: `<p>Someone requested Beezio deals and events near ZIP ${body.zip}.</p><p><a href="${url}">Confirm your newsletter subscription</a></p><p>If you did not request this, you can ignore this message. The link expires in 24 hours.</p>`,
            idempotencyKey: 'local-newsletter-confirm/' + token, timeoutMs: 5000,
          });
          sent = result.sent;
        } finally {
          if (!sent) {
            await db.from('local_newsletter_subscriptions')
              .update({ confirmation_token: null, pending_zip: null, confirmation_requested_at: null })
              .eq('confirmation_token', token);
          }
        }
        if (!sent) return reply(503, { error: 'Could not send confirmation. Please try again later.' });
      }
      // A repeated or throttled request never discloses whether the email is subscribed.
      return reply(202, { ok: true });
    }

    const token = oneClick ? event.queryStringParameters?.token : body.token;
    if (typeof token !== 'string' || !isActivityId(token)) return reply(400, { error: 'This newsletter link is invalid.' });
    if (action === 'confirm') {
      const { data, error } = await db.rpc('confirm_guest_local_newsletter', { p_token: token });
      if (error) throw error;
      return data ? reply(200, { ok: true }) : reply(404, { error: 'This confirmation link has expired or was already used.' });
    }
    if (action === 'unsubscribe') {
      const { error } = await db.from('local_newsletter_subscriptions')
        .update({ unsubscribed_at: new Date().toISOString(), confirmation_token: null, pending_zip: null })
        .eq('opt_out_token', token);
      if (error) throw error;
      return reply(200, { ok: true });
    }
    return reply(404, { error: 'Newsletter action not found.' });
  } catch {
    return reply(503, { error: 'Newsletter settings are temporarily unavailable. Try again shortly.' });
  }
};
