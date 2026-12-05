import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { safeClassifiedLink } from '../src/lib/localClassifieds';

it('only renders public HTTPS links without credentials', () => {
  expect(safeClassifiedLink('https://shop.example/contact')).toBe('https://shop.example/contact');
  for (const invalid of ['javascript:alert(1)', 'http://shop.example', '//shop.example', 'https://user@shop.example', 'https://127.0.0.1/', 'https://shop.example\\@wrong.example', 'https://shop.example/with space']) {
    expect(safeClassifiedLink(invalid)).toBe('');
  }
});

it('keeps community posts town-scoped and private until approval, with owner and report protections', async () => {
  const db = new PGlite();
  const owner = '00000000-0000-4000-8000-000000000001';
  const neighbor = '00000000-0000-4000-8000-000000000002';
  const admin = '00000000-0000-4000-8000-000000000003';
  const unverified = '00000000-0000-4000-8000-000000000004';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email_confirmed_at timestamptz);
      insert into auth.users values ('${owner}',now()), ('${neighbor}',now()), ('${admin}',now()), ('${unverified}',null);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('test.account_user', true), '')::uuid $$;
      create function public.classified_is_role(allowed text[]) returns boolean language sql stable as
        $$ select current_setting('test.account_role', true) = any(allowed) $$;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261205105400_local_classified_posts.sql', import.meta.url), 'utf8'));
    const as = (role: 'authenticated' | 'anon', id: string, accountRole = 'buyer') =>
      db.exec(`reset role; set role ${role}; set test.account_user = '${id}'; set test.account_role = '${accountRole}';`);
    const submit = (city = 'Ottumwa', state = 'IA', cat = 'for_rent', url = 'https://owner.example/contact') =>
      db.query<{ id: string }>('select public.local_classified_submit($1,$2,$3,$4,$5,$6) as id',
        [city, state, cat, 'Apartment available', 'One bedroom available next month.', url]);
    const feed = (city = 'ottumwa', state = 'ia', category: string | null = null) =>
      db.query('select * from public.local_classified_feed($1,$2,$3)', [city, state, category]);
    const moderate = (id: string, decision: string) => db.query('select public.local_classified_moderate($1,$2)', [id, decision]);
    const close = (id: string) => db.query('select public.local_classified_close($1)', [id]);
    const report = (id: string) => db.query('select public.local_classified_report($1,$2)', [id, 'Suspicious rental offer']);

    await as('anon', '');
    await expect(submit()).rejects.toThrow(/permission denied/);
    await as('authenticated', unverified);
    await expect(submit()).rejects.toThrow(/Verify your account/);
    await as('authenticated', owner);
    await expect(submit('Ottumwa', 'ZZ')).rejects.toThrow(/check constraint/);
    await expect(submit('Ottumwa', 'IA', 'cars')).rejects.toThrow(/check constraint/);
    await expect(submit('Ottumwa', 'IA', 'for_rent', 'https://name@owner.example')).rejects.toThrow(/check constraint/);
    const [post] = (await submit()).rows;
    const [second] = (await submit('Ottumwa', 'IA', 'help_wanted', '')).rows;
    const [third] = (await submit('Ottumwa', 'IA', 'housing_wanted', '')).rows;
    await submit('Daytona Beach', 'FL');
    await submit('Ottumwa', 'FL');
    await expect(submit()).rejects.toThrow(/five posts per day/);
    await expect(db.query('update public.local_classified_posts set status = $1', ['approved'])).rejects.toThrow(/permission denied/);
    await expect(moderate(post.id, 'approved')).rejects.toThrow(/Not authorized/);
    expect((await db.query('select id from public.local_classified_posts')).rows).toHaveLength(5);
    expect((await feed()).rows).toHaveLength(0);

    await as('authenticated', neighbor);
    expect((await db.query('select id from public.local_classified_posts')).rows).toHaveLength(0);
    await expect(close(post.id)).rejects.toThrow(/cannot close/);
    await expect(report(post.id)).rejects.toThrow(/cannot be reported/);

    await as('authenticated', admin, 'admin');
    await moderate(post.id, 'approved');
    await moderate(second.id, 'approved');
    await moderate(third.id, 'approved');

    await as('anon', '');
    const rows = (await feed(' OTTUMWA ', 'ia')).rows;
    expect(rows).toHaveLength(3);
    expect(rows.find(row => (row as { id: string }).id === post.id)).toMatchObject({ contact_url: 'https://owner.example/contact' });
    expect(rows[0]).not.toHaveProperty('author_id');
    expect(rows[0]).not.toHaveProperty('status');
    expect((await feed('Ottumwa', 'FL')).rows).toHaveLength(0);
    expect((await feed('Daytona Beach', 'FL')).rows).toHaveLength(0);
    expect((await feed('Ottumwa', 'IA', 'housing_wanted')).rows).toHaveLength(1);
    await expect(db.query('select * from public.local_classified_posts')).rejects.toThrow(/permission denied/);

    await as('authenticated', neighbor);
    await report(post.id);
    await report(post.id);
    expect((await db.query('select * from public.local_classified_reports')).rows).toHaveLength(0);
    await as('authenticated', admin, 'admin');
    expect((await db.query('select * from public.local_classified_reports where not resolved')).rows).toHaveLength(1);
    await moderate(post.id, 'rejected');
    expect((await db.query('select * from public.local_classified_reports where not resolved')).rows).toHaveLength(0);
    expect((await feed()).rows).toHaveLength(2);

    await as('authenticated', owner);
    await close(second.id);
    await as('authenticated', admin, 'admin');
    await expect(moderate(second.id, 'approved')).rejects.toThrow(/closed or missing/);
    await db.exec('reset role');
    await db.query("update public.local_classified_posts set expires_at = now() - interval '1 minute' where id = $1", [third.id]);
    await as('anon', '');
    expect((await feed()).rows).toHaveLength(0);
  } finally {
    await db.close();
  }
}, 20000);
