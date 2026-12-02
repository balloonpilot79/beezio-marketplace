import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { buildLocalNewsletter, parseNewsletterCoordinates, selectNewsletterItems, type NewsletterItem } from '../netlify/functions/_lib/local-newsletter';

const eventId = '00000000-0000-4000-8000-000000000100';
const event: NewsletterItem = {
  kind: 'events', id: eventId, title: 'Jingle Bell Bash <market>',
  city: 'Ottumwa', state: 'IA', zip: '52501', starts_at: '2030-12-03T00:00:00Z', ends_at: '2030-12-03T01:00:00Z',
};

describe('local newsletter', () => {
  it('matches by ZIP and nearby distance, skips distant content and uses direct item links', () => {
    const coordinates = parseNewsletterCoordinates('52501,41.044,-92.429\n52530,40.98,-92.5\n32801,28.542,-81.374');
    const distant = { ...event, zip: '32801' };
    expect(selectNewsletterItems('52530', [event, distant], coordinates)).toEqual([event]);
    expect(selectNewsletterItems('00000', [event], coordinates)).toEqual([]);
    const token = '00000000-0000-4000-8000-000000000101';
    const message = buildLocalNewsletter('52501', [event], token, 'PO Box <118>');
    expect(message.html).toContain('https://beezio.co/events/' + eventId);
    expect(message.html).toContain('Jingle Bell Bash &lt;market&gt;');
    expect(message.html).toContain('PO Box &lt;118&gt;');
    expect(message.html).toContain('#unsubscribe=' + token);
    expect(message.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('requires consent and email confirmation, protects subscriber data and claims at most one delivery', async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        create role anon;
        create role authenticated;
        create role service_role bypassrls;
        create schema auth;
        create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz);
        create table public.business_events (id uuid primary key default gen_random_uuid(), status text not null);
      `);
      await db.exec(readFileSync('supabase/migrations/20261202112500_local_newsletter.sql', 'utf8'));
      await db.exec(`
        insert into auth.users values
          ('00000000-0000-4000-8000-000000000001','shopper@test.example','{"zip_code":"52501","local_newsletter_opt_in":true}',null),
          ('00000000-0000-4000-8000-000000000002','declined@test.example','{"zip_code":"52501","local_newsletter_opt_in":false}',now());
      `);
      expect((await db.query('select id from local_newsletter_subscriptions')).rows).toEqual([]);
      await db.exec("update auth.users set email_confirmed_at=now() where email='shopper@test.example'");
      const subscriber = (await db.query<{ id: string; zip: string }>('select id,zip from local_newsletter_subscriptions')).rows[0];
      expect(subscriber?.zip).toBe('52501');
      expect((await db.query("select has_table_privilege('anon','local_newsletter_subscriptions','SELECT') as allowed")).rows)
        .toEqual([{ allowed: false }]);

      const pending = await db.query<{ token: string }>(
        "select request_guest_local_newsletter('guest@test.example','32801','visitor-a') as token",
      );
      const token = pending.rows[0].token;
      expect(token).toMatch(/^[a-f0-9-]{36}$/);
      expect((await db.query("select request_guest_local_newsletter('guest@test.example','32801','visitor-a') as token")).rows)
        .toEqual([{ token: null }]);
      expect((await db.query('select confirmed_at from local_newsletter_subscriptions where email=$1', ['guest@test.example'])).rows)
        .toEqual([{ confirmed_at: null }]);
      expect((await db.query('select confirm_guest_local_newsletter($1::uuid) as ok', [token])).rows).toEqual([{ ok: true }]);
      expect((await db.query('select confirm_guest_local_newsletter($1::uuid) as ok', [token])).rows).toEqual([{ ok: false }]);

      const claim = (day: string) => db.query('select id from claim_local_newsletter_recipients(array[$1::uuid], $2::date)', [subscriber.id, day]);
      expect((await claim('2030-12-01')).rows).toEqual([{ id: subscriber.id }]);
      expect((await claim('2030-12-01')).rows).toEqual([]);
      expect((await claim('2030-12-02')).rows).toEqual([]);
      await db.exec("update local_newsletter_deliveries set attempted_at=now()-interval '24 hours'");
      await db.exec("update local_newsletter_subscriptions set unsubscribed_at=now() where email='shopper@test.example'");
      expect((await claim('2030-12-02')).rows).toEqual([]);

      await db.exec("insert into business_events(status) values ('draft')");
      expect((await db.query('select newsletter_published_at is not null as published from business_events')).rows).toEqual([{ published: false }]);
      await db.exec("update business_events set status='published'");
      expect((await db.query('select newsletter_published_at is not null as published from business_events')).rows).toEqual([{ published: true }]);
    } finally {
      await db.close();
    }
  }, 15000);
});
