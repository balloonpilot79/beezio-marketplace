import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

it('limits static town events to current, public, staff-approved community submissions', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('00000000-0000-4000-8000-000000000001');
      create function auth.uid() returns uuid language sql stable as
        $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as
        $$select jsonb_build_object('app_metadata',jsonb_build_object('directory_publisher',
          current_setting('test.publisher',true) = 'yes'))$$;
      create function public.classified_is_role(allowed text[]) returns boolean language sql stable as
        $$select current_setting('test.admin',true) = 'yes' and 'admin' = any(allowed)$$;
      create table public.business_events(
        id uuid primary key default gen_random_uuid(), owner_user_id uuid,
        title text, description text, venue text, city text, state text, zip text,
        starts_at timestamptz, ends_at timestamptz, image_url text, status text, event_type text,
        classified_listing_id uuid, event_category text, event_url text
      );
      grant update(title,status) on public.business_events to authenticated;
      grant select(id) on public.business_events to authenticated;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261205143200_directory_publishable_community_events.sql',
      import.meta.url), 'utf8'));
    async function add(title: string, city = 'Ottumwa', state = 'IA',
      status = 'published', type = 'community', interval = '1 day', classified = false) {
      const { rows: [row] } = await db.query<{ id: string }>(`
        insert into public.business_events(title,description,owner_user_id,venue,city,state,zip,starts_at,ends_at,
                                          status,event_type,classified_listing_id,event_url)
        values ($1,'organizer text','00000000-0000-4000-8000-000000000001','Town Hall',$2,$3,'52501',
                now()+$6::interval,now()+$6::interval+interval '2 hours',$4,$5,
                case when $7::boolean then gen_random_uuid() end,'https://example.org/event') returning id
      `, [title, city, state, status, type, interval, classified]);
      return row.id;
    }
    const first = await add('Community concert');
    const second = await add('Unapproved');
    await add('Wrong town', 'Fairfield');
    await add('Wrong state', 'Ottumwa', 'FL');
    await add('Draft', 'Ottumwa', 'IA', 'draft');
    await add('Canceled', 'Ottumwa', 'IA', 'cancelled');
    await add('Business event', 'Ottumwa', 'IA', 'published', 'business');
    await add('Expired', 'Ottumwa', 'IA', 'published', 'community', '-1 day');
    await add('Classified event', 'Ottumwa', 'IA', 'published', 'community', '1 day', true);
    await add('Outside snapshot window', 'Ottumwa', 'IA', 'published', 'community', '61 days');
    const setIdentity = (role: 'anon'|'authenticated', admin = false, publisher = false) =>
      db.exec(`reset role; set role ${role}; set test.admin = '${admin ? 'yes' : 'no'}'; set test.publisher = '${publisher ? 'yes' : 'no'}';`);
    const reviews = (filter = 'all') => db.query<{ id: string; review_status: string; review_token: string }>(`
      select id,review_status,review_token from public.directory_list_community_event_reviews($1, 50, 'Ottumwa', 'IA')
    `, [filter]);
    const publishable = () => db.query(`
      select * from public.directory_publishable_community_events('ottumwa','ia',now(),now()+interval '1440 hours')
    `);
    const decide = (id: string, approved: boolean, token: string) =>
      db.query('select public.directory_set_community_event_approval($1,$2,$3)', [id, approved, token]);

    await setIdentity('anon');
    await expect(publishable()).rejects.toThrow(/permission denied/i);
    await setIdentity('authenticated');
    await expect(publishable()).rejects.toThrow(/publisher access required/i);
    await expect(reviews()).rejects.toThrow(/administrator access required/i);
    await expect(decide(first, true, '0'.repeat(64))).rejects.toThrow(/administrator access required/i);
    await expect(db.query("insert into public.town_event_approvals(event_id,decision,review_token) values ($1,'approved',$2)",
      [first, '0'.repeat(64)])).rejects.toThrow(/permission denied/i);
    await db.exec("set test.publisher = 'yes'");
    expect((await publishable()).rows).toEqual([]);
    await expect(decide(first, true, '0'.repeat(64))).rejects.toThrow(/administrator access required/i);

    await db.exec("set test.publisher = 'no'; set test.admin = 'yes'");
    const queue = (await reviews('pending')).rows;
    expect(queue.map(row => row.id)).toContain(first);
    expect(queue.map(row => row.id)).toContain(second);
    expect(queue).toHaveLength(3); // two upcoming in window + one outside the snapshot window
    const token = queue.find(row => row.id === first)!.review_token;
    await decide(first, true, token);
    expect((await reviews('approved')).rows).toHaveLength(1);
    await expect(publishable()).rejects.toThrow(/publisher access required/i);

    await db.exec("set test.admin = 'no'; set test.publisher = 'yes'");
    const published = (await publishable()).rows;
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({ id: first, title: 'Community concert', venue: 'Town Hall' });
    expect(Object.keys(published[0] as object).sort()).toEqual([
      'event_url', 'id', 'image_url', 'starts_at', 'title', 'venue', 'zip',
    ]);
    await db.query("update public.business_events set title='Changed by organizer' where id=$1", [first]);
    expect((await publishable()).rows).toEqual([]);
    await db.query("update public.business_events set title='Community concert' where id=$1", [first]);
    expect((await publishable()).rows).toEqual([]);

    await db.exec("set test.admin = 'yes'; set test.publisher = 'no'");
    await db.query("update public.business_events set title='Organizers edit again' where id=$1", [first]);
    await expect(decide(first, true, token)).rejects.toThrow(/event changed/i);
    const changed = (await reviews('pending')).rows.find(row => row.id === first)!;
    await decide(first, true, changed.review_token);
    await decide(first, false, changed.review_token);
    expect((await reviews('revoked')).rows).toHaveLength(1);

    await db.exec("set test.admin = 'no'; set test.publisher = 'yes'");
    expect((await publishable()).rows).toEqual([]);
  } finally {
    await db.close();
  }
}, 20000);
