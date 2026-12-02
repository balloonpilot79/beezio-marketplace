import { localNewsletterEnabled } from './_lib/newsletter-config';
import type { Config } from '@netlify/functions';
import { createHash } from 'node:crypto';
import { SEARCH_ORIGIN } from '../../shared/searchMetadata';
import { createSupabaseAdmin } from './_lib/supabase';
import { buildLocalNewsletter, parseNewsletterCoordinates, selectNewsletterItems, type NewsletterItem } from './_lib/local-newsletter';

const formatDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' });
const fields = 'id,title,city,state,zip,starts_at,ends_at';
type Recipient = { id: string; email: string; zip: string; opt_out_token: string };

export default async function localNewsletterDigest() {
  const address = process.env.NEWSLETTER_MAILING_ADDRESS?.trim();
  const key = process.env.RESEND_API_KEY?.trim();
  if (!localNewsletterEnabled() || !address || !key) return Response.json({ sent: 0, reason: 'sender_configuration_missing' });

  const db = createSupabaseAdmin();
  const now = new Date();
  const day = formatDay.format(now);
  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const at = now.toISOString();
  const [deals, events] = await Promise.all([
    db.from('business_promotions').select(fields).eq('placement', 'daily_deal').eq('cancelled', false)
      .gte('starts_at', since).lte('starts_at', at).gt('ends_at', at).order('starts_at').limit(1000),
    db.from('business_events').select(fields).eq('status', 'published')
      .gte('newsletter_published_at', since).lte('newsletter_published_at', at)
      .gt('ends_at', at).order('starts_at').limit(1000),
  ]);
  if (deals.error || events.error) return Response.json({ sent: 0, reason: 'activity_unavailable' }, { status: 503 });
  const items = [
    ...(deals.data || []).map(item => ({ ...item, kind: 'deals' as const })),
    ...(events.data || []).map(item => ({ ...item, kind: 'events' as const })),
  ] as NewsletterItem[];
  if (!items.length) return Response.json({ sent: 0 });

  const coordResponse = await fetch(SEARCH_ORIGIN + '/data/us-zcta-2024.csv', {
    signal: AbortSignal.timeout(4000),
  }).catch(() => undefined);
  const coordinates = parseNewsletterCoordinates(coordResponse?.ok ? await coordResponse.text() : '');
  const content = new Map<string, NewsletterItem[]>();
  const batchSize = 100;
  const from = process.env.EMAIL_FROM?.trim() || 'Beezio <no-reply@beezio.co>';
  let sentCount = 0;

  const deliver = async (ids: string[]) => {
    const { data: claimed, error } = await db.rpc('claim_local_newsletter_recipients', { p_ids: ids, p_day: day });
    if (error) throw new Error('delivery_claim_failed');
    const recipients = ((claimed || []) as Recipient[]).filter(row => content.get(row.zip)?.length)
      .sort((a, b) => a.id.localeCompare(b.id));
    if (!recipients.length) return;

    const payload = recipients.map(recipient => ({
      from,
      to: [recipient.email],
      ...buildLocalNewsletter(recipient.zip, content.get(recipient.zip)!, recipient.opt_out_token, address),
    }));
    const digest = createHash('sha256').update(recipients.map(row => row.id).join(',')).digest('hex');
    const response = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        'Idempotency-Key': `local-newsletter/${day}/${digest}`,
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error('provider_rejected_batch_' + response.status);

    const delivered = recipients.map(row => row.id);
    const sent = new Date().toISOString();
    const result = await db.from('local_newsletter_deliveries').update({ sent_at: sent })
      .eq('edition_day', day).in('subscription_id', delivered);
    if (result.error) console.error('[local-newsletter-digest] could not mark all accepted deliveries');
    sentCount += delivered.length;
  };

  try {
    let cursor = '';
    let candidates: string[] = [];
    while (true) {
      const query = db.from('local_newsletter_subscriptions').select('id,zip')
        .not('confirmed_at', 'is', null).is('unsubscribed_at', null).not('zip', 'is', null).order('id').limit(250);
      const { data, error } = await (cursor ? query.gt('id', cursor) : query);
      if (error) throw new Error('subscriber_list_unavailable');
      for (const subscriber of data || []) {
        if (!content.has(subscriber.zip)) content.set(subscriber.zip, selectNewsletterItems(subscriber.zip, items, coordinates));
        if (content.get(subscriber.zip)?.length) candidates.push(subscriber.id);
        if (candidates.length >= batchSize) {
          await deliver(candidates);
          candidates = [];
        }
      }
      if (!data || data.length < 250) break;
      cursor = data[data.length - 1].id;
    }
    if (candidates.length) await deliver(candidates);
    return Response.json({ sent: sentCount });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unexpected_delivery_error';
    console.error('[local-newsletter-digest]', reason);
    return Response.json({ sent: sentCount, reason }, { status: 503 });
  }
}

// 9 a.m. CST / 10 a.m. CDT. One run per day and no send when the area has no new listings.
export const config: Config = { schedule: '0 15 * * *' };
