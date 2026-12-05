import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

it('only the directory publisher can read already-public claim identifiers for one town', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create function auth.jwt() returns jsonb language sql stable
        as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
      create table public.store_settings (id int primary key, subdomain text);
      create table public.directory_crm_businesses (source_id text, market text, owner_profile_id int, store_id int);
      insert into public.store_settings values (1, 'flower-shop'), (2, 'bad/slug');
      insert into public.directory_crm_businesses values
        ('node-1','sample-town-fl', 7, 1), ('node-2','sample-town-fl', null, null),
        ('node-3','other-town-fl', 8, 1), ('node-4','sample-town-fl', 9, 2);
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261205141100_directory_publisher_claimed_stores.sql', import.meta.url), 'utf8'));
    const lookup = () => db.query("select public.directory_publisher_claimed_stores('sample-town-fl') as claims");
    await db.exec('set role anon');
    await expect(lookup()).rejects.toThrow(/permission denied/);
    await db.exec("reset role; set role authenticated; set test.jwt = '{\"user_metadata\":{\"directory_publisher\":true}}'");
    await expect(lookup()).rejects.toThrow(/publisher access required/i);
    await db.exec("set test.jwt = '{\"app_metadata\":{\"directory_publisher\":true}}'");
    expect((await lookup()).rows).toEqual([{claims:{'node-1':'/store/flower-shop','node-4':''}}]);
    await expect(db.query('select owner_profile_id from public.directory_crm_businesses')).rejects.toThrow(/permission denied/);
  } finally { await db.close(); }
}, 20_000);
