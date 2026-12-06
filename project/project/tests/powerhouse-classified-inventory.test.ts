import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { parseInventoryUpload, inventoryImportTemplate, vehicleInventoryCsvTemplate } from '../src/pages/classifiedInventoryFile';

it('previews only bounded JSON record arrays and provides non-publishable templates', () => {
  expect(parseInventoryUpload('\uFEFF' + inventoryImportTemplate('property'))).toHaveLength(1);
  expect(parseInventoryUpload(inventoryImportTemplate('vehicle'))[0]).toMatchObject({ category: 'cars', photos: [] });
  expect(() => parseInventoryUpload('{"wrong":"shape"}')).toThrow(/1–25/);
  expect(() => parseInventoryUpload('[null]')).toThrow(/object/);
  expect(() => parseInventoryUpload('☃'.repeat(100_000))).toThrow(/250 KB/);
  expect(() => parseInventoryUpload('[invalid]')).toThrow(/valid JSON/);
});

const csvHeader = 'inventory_id,category,title,description,price_cents,city,state,zip,contact_email,year,make,model,mileage,condition,photo_8,photo_1';
const csvRecord = '0001,cars,"2019, model","Quoted ""detail""\nwith a second line",2345600,Daytona Beach,FL,00123,sales@dealer.example,2019,Example,Model,24500,Used,https://dealer.example/eighth,https://dealer.example/first';

it('reads the vehicle CSV template, quotes, multiline cells, leading zeroes and numbered photos', () => {
  expect(parseInventoryUpload(vehicleInventoryCsvTemplate(), 'csv')[0]).toMatchObject({ category: 'cars', photos: [], details: { condition: 'Used' } });
  expect(parseInventoryUpload('\uFEFF' + csvHeader + '\r\n' + csvRecord + '\r\n', 'csv')).toEqual([{
    inventory_id: '0001', category: 'cars', title: '2019, model',
    description: 'Quoted "detail"\nwith a second line', price_cents: 2345600, city: 'Daytona Beach',
    state: 'FL', zip: '00123', contact_email: 'sales@dealer.example',
    details: { year: '2019', make: 'Example', model: 'Model', mileage: '24500', condition: 'Used' },
    photos: ['https://dealer.example/first', 'https://dealer.example/eighth'],
  }]);
});

it('rejects malformed vehicle CSV or attempts to supply fields outside the server import contract', () => {
  expect(() => parseInventoryUpload(csvHeader + ',owner_id\n' + csvRecord + ',another', 'csv')).toThrow(/unknown/);
  expect(() => parseInventoryUpload(csvHeader + ',ZIP\n' + csvRecord + ',00123', 'csv')).toThrow(/repeated/);
  expect(() => parseInventoryUpload('inventory_id,title\n0001,Test', 'csv')).toThrow(/missing required/);
  expect(() => parseInventoryUpload(csvHeader + '\n' + csvRecord + ',extra', 'csv')).toThrow(/expected 16 columns/);
  expect(() => parseInventoryUpload(csvHeader + '\n' + csvRecord.replace('2345600', '24.99'), 'csv')).toThrow(/whole cents/);
  expect(() => parseInventoryUpload(csvHeader + '\n"unfinished', 'csv')).toThrow(/quoted field/);
  expect(() => parseInventoryUpload([csvHeader, ...Array.from({ length: 26 }, () => csvRecord)].join('\n'), 'csv')).toThrow(/1–25/);
  expect(() => parseInventoryUpload('☃'.repeat(100_000), 'csv')).toThrow(/250 KB/);
});

it('imports only paid, verified owners’ own records and reuses the original moderation workflow', async () => {
  const db = new PGlite();
  const seller = '00000000-0000-4000-8000-000000000001';
  const other = '00000000-0000-4000-8000-000000000002';
  const admin = '00000000-0000-4000-8000-000000000003';
  const unpaid = '00000000-0000-4000-8000-000000000004';
  const unverified = '00000000-0000-4000-8000-000000000005';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      grant usage on schema auth to anon, authenticated;
      create table auth.users (id uuid primary key, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('test.account_user', true), '')::uuid $$;
      create table public.user_roles (user_id uuid, role text, is_active boolean);
      create table public.business_events (owner_user_id uuid);
      alter table public.business_events enable row level security;
      insert into auth.users values ('${seller}',now()), ('${other}',now()), ('${admin}',now()), ('${unpaid}',now()), ('${unverified}',null);
      insert into public.user_roles values ('${seller}','seller',true), ('${other}','seller',true), ('${admin}','admin',true), ('${unpaid}','seller',true), ('${unverified}','seller',true);
      create table public.test_entitlements (owner_id uuid primary key, is_active boolean not null);
      insert into public.test_entitlements values ('${seller}',true), ('${other}',true), ('${unpaid}',false), ('${unverified}',true);
      create function public.has_directory_powerhouse(owner_user_id uuid) returns boolean language sql stable
        security definer set search_path = '' as $$
        select coalesce((select is_active from public.test_entitlements where owner_id = owner_user_id),false)
      $$;
      revoke all on function public.has_directory_powerhouse(uuid) from public;
      grant execute on function public.has_directory_powerhouse(uuid) to service_role;
    `);
    const migration = async (name: string) => db.exec(await readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8'));
    await migration('20261202153549_classified_listings');
    await migration('20261203162105_classified_photo_limits');
    await migration('20261205195820_powerhouse_classified_inventory');
    await db.exec(`
      insert into public.classified_verifications(owner_id,kind,business_name,license_number,license_state,status) values
        ('${seller}','vehicle','Example dealer','FL001','FL','verified'),
        ('${seller}','property','Example agent','FL002','FL','verified'),
        ('${other}','vehicle','Other dealer','FL003','FL','verified'),
        ('${other}','property','Other agent','FL004','FL','review'),
        ('${unpaid}','vehicle','Unpaid dealer','FL005','FL','verified'),
        ('${unverified}','vehicle','Unverified dealer','FL006','FL','verified');
    `);
    const as = (role: 'anon' | 'authenticated', id = '') =>
      db.exec(`reset role; set role ${role}; set test.account_user = '${id}';`);
    const available = async (kind = 'vehicle') =>
      (await db.query<{ allowed: boolean }>('select public.classified_inventory_available($1) as allowed',[kind])).rows[0].allowed;
    const bulk = async (rows: unknown[], kind = 'vehicle') =>
      (await db.query<{ receipt: unknown }>('select public.classified_import_inventory($1,$2::jsonb) as receipt',[kind, JSON.stringify(rows)])).rows[0].receipt;
    const base = {
      inventory_id: 'Lot-123', category: 'cars', title: '2019 Example model', description: 'Vehicle on hand with service history.',
      price_cents: 2_345_600, city: 'Daytona Beach', state: 'FL', zip: '32114', photos: ['https://dealer.example/real-photo.webp'],
      contact_email: 'sales@dealer.example', details: { year: '2019', make: 'Example', model: 'Model', mileage: '24500', condition: 'Used' },
    };
    const { inventory_id: _id, ...vehicleFields } = base;
    const property = {
      ...base, inventory_id: 'Lot-123', category: 'homes', title: 'Three-bedroom home', description: 'Listed with verified agent.',
      agent_name: 'Verified Agent', details: { bedrooms: '3' },
    };
    const all = () => db.query<{ id: string; title: string; owner_id: string; moderation: string; reach: string }>('select id,title,owner_id,moderation,reach from public.classified_listings order by title');

    await as('anon');
    await expect(bulk([base])).rejects.toThrow(/permission denied/);
    for (const id of [unpaid, unverified, admin]) {
      await as('authenticated', id);
      expect(await available()).toBe(false);
      await expect(bulk([base])).rejects.toThrow(/requires active Directory Powerhouse/);
    }

    // The existing single listing pathway remains available without a subscription.
    await as('authenticated', unpaid);
    await db.query('select public.classified_save(null,$1::jsonb)',[JSON.stringify({ ...vehicleFields, kind: 'vehicle', reach: 'local', availability: 'available', title: 'Manual listing' })]);
    expect((await all()).rows).toHaveLength(1);

    await as('authenticated', seller);
    expect(await available()).toBe(true);
    expect(await available('property')).toBe(true);
    await expect(db.query('select public.has_directory_powerhouse($1)',[seller])).rejects.toThrow(/permission denied/);
    await expect(db.query('select * from public.classified_inventory_imports')).rejects.toThrow(/permission denied/);
    await expect(bulk(Array.from({ length: 26 }, (_, i) => ({ ...base, inventory_id: String(i) })))).rejects.toThrow(/1 and 25/);
    await expect(bulk([{ ...base, owner_id: other, moderation: 'approved' }])).rejects.toThrow(/unsupported fields/);
    await expect(bulk([base, { ...base, inventory_id: 'lot-123' }])).rejects.toThrow(/Row 2.*more than once/);
    await expect(bulk([base, { ...base, inventory_id: 'Bad', photos: ['https://creds@dealer.example/a.webp'] }])).rejects.toThrow(/Row 2.*HTTPS/);
    await expect(bulk([{ ...base, photos: Array.from({ length: 9 }, (_, i) => `https://dealer.example/${i}.webp`) }])).rejects.toThrow(/8 photos/);
    await expect(bulk([base, { ...base, inventory_id: 'Bad', details: { year: 'bad data' } }])).rejects.toThrow(/Row 2.*numerical listing details/);
    expect((await all()).rows).toHaveLength(0);

    expect(await bulk([base])).toEqual({ added: 1, revised: 0, unchanged: 0 });
    expect(await bulk([property], 'property')).toEqual({ added: 1, revised: 0, unchanged: 0 });
    const [vehicle] = (await all()).rows;
    expect(vehicle).toMatchObject({ title: base.title, owner_id: seller, moderation: 'review', reach: 'local' });
    await as('anon');
    expect((await db.query('select * from public.classified_detail($1)',[vehicle.id])).rows).toHaveLength(0);
    await as('authenticated', admin);
    await db.query("select public.classified_admin_listing($1,'approved')",[vehicle.id]);
    await as('authenticated', seller);
    const baseCsv = 'inventory_id,category,title,description,price_cents,city,state,zip,contact_email,year,make,model,mileage,condition,photo_1\n'
      + 'lot-123,cars,2019 Example model,Vehicle on hand with service history.,2345600,Daytona Beach,FL,32114,sales@dealer.example,2019,Example,Model,24500,Used,https://dealer.example/real-photo.webp';
    expect(await bulk(parseInventoryUpload(baseCsv, 'csv'))).toEqual({ added: 0, revised: 0, unchanged: 1 });
    expect((await all()).rows[0].moderation).toBe('approved');
    expect(await bulk([{ ...base, description: 'Actual updated vehicle notes.' }])).toEqual({ added: 0, revised: 1, unchanged: 0 });
    expect((await all()).rows[0]).toMatchObject({ id: vehicle.id, moderation: 'review' });
    expect((await all()).rows).toHaveLength(2);

    await as('authenticated', other);
    expect(await available('property')).toBe(false);
    expect(await bulk([base])).toEqual({ added: 1, revised: 0, unchanged: 0 });
    expect((await all()).rows[0]).toMatchObject({ owner_id: other });
    expect((await all()).rows[0].id).not.toBe(vehicle.id);

    await db.exec("reset role; update public.test_entitlements set is_active = false where owner_id = '" + seller + "'");
    await as('authenticated', seller);
    await expect(bulk([base])).rejects.toThrow(/requires active Directory Powerhouse/);
    expect((await all()).rows).toHaveLength(2);
  } finally {
    await db.close();
  }
}, 20000);
