import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';

const id = (value: number) => '00000000-0000-4000-8000-' + String(value).padStart(12, '0');
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.user', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
    create function can_moderate_marketplace_reports() returns boolean language sql as
      $$ select auth.uid() = '${id(1)}'::uuid $$;
    create table profiles (id uuid primary key, user_id uuid);
    create table store_settings (id uuid primary key, seller_id uuid, store_name text, subdomain text);
    create table business_menu_items (id uuid primary key, owner_user_id uuid, name text, published boolean);
    create table business_events (id uuid primary key, owner_user_id uuid, title text, status text);
    create table business_promotions (id uuid primary key, owner_user_id uuid, title text, cancelled boolean, ad_checkout_id uuid);
    create table audit_log (actor_user_id uuid, action text, entity_type text, entity_id uuid, details jsonb);
    insert into profiles values ('${id(2)}','${id(3)}'), ('${id(4)}','${id(5)}');
    insert into store_settings values
      ('${id(6)}','${id(2)}','Ice Cream Shop','ice-cream'), ('${id(7)}','${id(4)}','Garden Store','garden');
    insert into business_menu_items values
      ('${id(8)}','${id(3)}','Draft',false), ('${id(9)}','${id(3)}','Cone',true), ('${id(10)}','${id(5)}','Other draft',false);
    insert into business_events values ('${id(11)}','${id(3)}','Canceled event','cancelled'),
      ('${id(12)}','${id(3)}','Public event','published');
    insert into business_promotions values ('${id(13)}','${id(3)}','Canceled ad',true,null),
      ('${id(14)}','${id(3)}','Paid ad',true,'${id(15)}');
  `);
  const migration = readdirSync('supabase/migrations').find(name => name.endsWith('_admin_storefront_cleanup.sql'))!;
  await db.exec(readFileSync('supabase/migrations/' + migration, 'utf8'));
});
afterAll(async () => db.close());

const asUser = (user: string) => db.exec(`set role authenticated; set "test.user" = '${user}'`);
const remove = (item: string, kind: string, reason = 'Remove test data') =>
  db.query('select admin_storefront_cleanup($1, null, $2, $3, $4)', [id(6), kind, item, reason]);

it('lists only authorized inactive records for the selected storefront', async () => {
  await asUser(id(3));
  await expect(db.query("select admin_storefront_cleanup(p_search => 'ice')")).rejects.toThrow('active admin');
  await asUser(id(1));
  const search = await db.query<{ result: { stores: { id: string }[] } }>(
    "select admin_storefront_cleanup(p_search => 'ice-cream') as result");
  expect(search.rows[0].result.stores.map(store => store.id)).toEqual([id(6)]);
  const store = await db.query<{ result: { items: { id: string }[]; published_menu_count: number } }>(
    'select admin_storefront_cleanup(p_store => $1) as result', [id(6)]);
  expect(store.rows[0].result.published_menu_count).toBe(1);
  expect(store.rows[0].result.items.map(item => item.id).sort()).toEqual([id(8), id(11), id(13)]);
});

it('protects live, paid and other storefront records and atomically audits an eligible deletion', async () => {
  await asUser(id(1));
  await expect(remove(id(9), 'menu')).rejects.toThrow('no longer eligible');
  await expect(remove(id(10), 'menu')).rejects.toThrow('no longer eligible');
  await expect(remove(id(12), 'event')).rejects.toThrow('no longer eligible');
  await expect(remove(id(14), 'promotion')).rejects.toThrow('no longer eligible');
  await expect(remove(id(8), 'menu', ' ')).rejects.toThrow('enter a reason');
  await remove(id(8), 'menu');
  await expect(remove(id(8), 'menu')).rejects.toThrow('no longer eligible');
  await db.exec('reset role');
  expect((await db.query('select actor_user_id,entity_id from audit_log')).rows)
    .toEqual([{ actor_user_id: id(1), entity_id: id(8) }]);
  expect((await db.query('select id from business_menu_items order by id')).rows)
    .toEqual([{ id: id(9) }, { id: id(10) }]);
});
