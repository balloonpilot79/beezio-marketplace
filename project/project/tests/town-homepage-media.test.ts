import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

it('publishes town homepage media while limiting changes and uploads to administrators', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
      create table storage.objects (bucket_id text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant insert on storage.objects to authenticated;
      create function public.classified_is_role(allowed text[]) returns boolean language sql stable
        as $$ select current_setting('test.account_role', true) = any(allowed) $$;
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261203175044_town_homepage_media.sql', import.meta.url), 'utf8'));
    const setRole = (role: string, accountRole: string) =>
      db.exec(`reset role; set role ${role}; set test.account_role = '${accountRole}';`);
    const setPhoto = (city: string, state: string, url: string) => db.query(`
      insert into public.town_homepage_media(city,state,photo_url) values ($1,$2,$3)
      on conflict (state, city_key) do update set photo_url = excluded.photo_url
    `, [city, state, url]);
    const photo = 'https://example.com/daytona.webp';
    const replacement = 'https://example.com/boardwalk.webp';
    await setRole('authenticated', 'seller');
    await expect(setPhoto('Daytona Beach', 'FL', photo)).rejects.toThrow(/row-level security/);
    await expect(db.exec("insert into storage.objects values ('town-homepage-media')")).rejects.toThrow(/row-level security/);

    await setRole('authenticated', 'admin');
    await db.exec("insert into storage.objects values ('town-homepage-media')");
    await setPhoto('Daytona Beach', 'FL', photo);
    await setPhoto('daytona  beach', 'FL', replacement);
    await setPhoto('Daytona Beach', 'IA', 'https://example.com/other.webp');
    await db.query(`update public.town_homepage_media set featured_business_owner_id = $1 where state = 'FL'`,
      ['00000000-0000-4000-8000-000000000001']);

    await setRole('anon', '');
    const florida = "select photo_url, featured_business_owner_id from public.town_homepage_media where state='FL' and city_key='daytona beach'";
    expect((await db.query(florida)).rows).toEqual([{
      photo_url: replacement,
      featured_business_owner_id: '00000000-0000-4000-8000-000000000001',
    }]);
    await expect(db.exec('delete from public.town_homepage_media')).rejects.toThrow(/permission denied/);

    await setRole('authenticated', 'seller');
    await db.exec("delete from public.town_homepage_media where state='FL'");
    expect((await db.query(florida)).rows).toHaveLength(1);

    await setRole('authenticated', 'admin');
    await db.exec("delete from public.town_homepage_media where state='FL'");
    expect((await db.query(florida)).rows).toEqual([]);
  } finally {
    await db.close();
  }
}, 20000);
