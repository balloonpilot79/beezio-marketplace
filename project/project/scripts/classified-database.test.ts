import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const seller = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const admin = '10000000-0000-0000-0000-000000000003';
const db = new PGlite();
const session = async (role: string, user = '') => {
  await db.exec(`reset role; set role ${role}; set request.jwt.claim.sub = '${user}';`);
};
const scalar = async (sql: string, params: unknown[] = []) => (await db.query<{ result: unknown }>(sql, params)).rows[0]?.result;
const fixtures = {
  property: {
    kind: 'property', category: 'farmland', title: 'Tillable farm near Ottumwa', description: 'Iowa farmland with deeded access.',
    price_cents: 120000000, city: 'Ottumwa', state: 'IA', county: 'Wapello', zip: '52501', address: '100 Test Road',
    photos: ['https://example.com/farm.jpg', 'https://example.com/field.jpg'],
    details: { acreage: '100', tillable: '90' }, agent_name: 'Listing Agent', contact_email: 'agent@example.com',
    external_url: 'https://example.com/farm', reach: 'local', availability: 'available',
  },
  vehicle: {
    kind: 'vehicle', category: 'trucks', title: 'Used pickup', description: 'Used pickup in inventory.',
    price_cents: 2300000, city: 'Ottumwa', state: 'IA', county: 'Wapello', zip: '52501',
    photos: ['https://example.com/pickup.jpg'], details: { year: '2021', mileage: '25000', make: 'Ford', model: 'F-150', condition: 'Used' },
    contact_phone: '6415550140', test_drive_url: 'https://example.com/test-drive', reach: '25',
    latitude: 41.02, longitude: -92.41, radius_miles: 25, availability: 'available',
  },
};
type Fixture = (typeof fixtures.property | Omit<typeof fixtures.vehicle, 'radius_miles'> & { radius_miles: number | null })
  & { targets?: string[]; private_owner?: boolean; owner_attestation?: boolean };
const save = (fields: Fixture, id: string | null = null) =>
  scalar('select public.classified_save($1,$2) result', [id, JSON.stringify(fields)]) as Promise<string>;
const detail = (id: string) => scalar('select count(*)::int result from public.classified_detail($1)', [id]);
const featured = (city: string, state: string, county = '', lat: number | null = null, lon: number | null = null) => scalar(
  "select coalesce(array_agg(id),'{}') result from public.classified_featured($1,$2,$3,'',$4,$5)",
  [city, state, county, lat, lon],
);
const verify = (owner: string, kind: string, decision = 'verified') =>
  db.query('select public.classified_admin_verify($1,$2,$3)', [owner, kind, decision]);
const moderate = (id: string, decision: string | null = 'approved', featureDays: number | null = null, expire = false) =>
  db.query('select public.classified_admin_listing($1,$2,$3,$4)', [id, decision, featureDays, expire]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated;
    create table public.user_roles(user_id uuid, role text, is_active boolean);
    create table public.business_events(
      id uuid primary key default gen_random_uuid(), owner_user_id uuid references auth.users,
      title text not null check (char_length(title) <= 150), description text, venue text not null,
      city text, state text, zip text, starts_at timestamptz, ends_at timestamptz,
      image_url text, status text, event_type text default 'business'
    );
    alter table public.business_events enable row level security;
    grant select on public.business_events to anon,authenticated;
    grant insert,update on public.business_events to authenticated;
    create policy events_public on public.business_events for select to anon,authenticated using (status='published' and ends_at > now());
    create policy events_owner_read on public.business_events for select to authenticated using (owner_user_id = auth.uid());
    create policy events_owner_write on public.business_events for insert to authenticated with check (owner_user_id = auth.uid());
    create policy events_owner_update on public.business_events for update to authenticated using (owner_user_id = auth.uid());
    insert into auth.users values ('${seller}',now()),('${other}',now()),('${admin}',now());
    insert into public.user_roles values ('${seller}','seller',true),('${other}','seller',true),('${admin}','admin',true);
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20261202153549_classified_listings.sql', import.meta.url), 'utf8'));
}, 20000);
afterAll(async () => db.close());

describe.sequential('classified listings through production SQL entry points', () => {
  let property: string;
  let vehicle: string;
  it('requires verification and admin moderation and protects ownership', async () => {
    await session('authenticated', seller);
    await expect(save(fixtures.property)).rejects.toThrow('verification');
    await db.exec("select public.classified_request_verification('property','Test Brokerage','IA-1234','IA')");
    await db.exec("select public.classified_request_verification('vehicle','Test Dealer','IA-4321','IA')");
    await expect(verify(seller, 'property')).rejects.toThrow('Admin access');
    await session('authenticated', admin);
    await verify(seller, 'property');
    await verify(seller, 'vehicle');
    await session('authenticated', seller);
    property = await save(fixtures.property);
    vehicle = await save(fixtures.vehicle);
    await expect(save({ ...fixtures.property, reach: 'cities' })).rejects.toThrow('targeting review');
    await expect(db.query("update public.classified_listings set moderation='approved'")).rejects.toThrow('permission denied');
    await session('authenticated', other);
    await expect(db.query("select public.classified_owner_status($1,'sold')", [property])).rejects.toThrow('unavailable');
    expect(await scalar('select count(*)::int result from public.classified_listings')).toBe(0);
    await session('anon');
    expect(await detail(property)).toBe(0);
    await session('authenticated', admin);
    await moderate(property);
    await moderate(vehicle);
  });

  it('finds public listings nationwide and matches homepage reach from the physical listing location', async () => {
    await session('anon');
    expect(await detail(property)).toBe(1);
    expect(await scalar('select count(*)::int result from public.classified_store_inventory($1)', [seller])).toBe(2);
    expect(await scalar("select count(*)::int result from public.classified_search('property','farmland','tillable')")).toBe(1);
    expect(await featured('Ottumwa', 'IA')).toEqual(expect.arrayContaining([property, vehicle]));
    expect(await featured('Fairfield', 'IA', '', 41.01, -91.97)).toEqual([vehicle]);
    expect(await featured('Des Moines', 'IA', '', 41.59, -93.62)).toEqual([]);
    expect(await featured('Orlando', 'FL', '', 28.54, -81.38)).toEqual([]);
    expect(await scalar("select test_drive_url result from public.classified_detail($1)", [vehicle])).toBe('https://example.com/test-drive');
    await session('authenticated', seller);
    await save({ ...fixtures.vehicle, reach: 'counties', radius_miles: null, targets: ['Jefferson County, IA'] }, vehicle);
    await session('anon');
    expect(await detail(vehicle)).toBe(0);
    await session('authenticated', admin);
    await moderate(vehicle);
    await session('anon');
    expect(await featured('Fairfield', 'IA', 'Jefferson')).toEqual([vehicle]);
    expect(await featured('Fairfield', 'IL', 'Jefferson')).toEqual([]);
  });

  it('links open houses into upcoming events and hides them after a property sells or expires', async () => {
    await session('authenticated', seller);
    const starts = new Date(Date.now() + 86400000).toISOString();
    const ends = new Date(Date.now() + 90000000).toISOString();
    const openHouse = () => scalar('select public.classified_open_house($1,$2,$3) result', [property, starts, ends]);
    const event = await openHouse();
    expect(event).toBeTruthy();
    expect(await openHouse()).toBe(event);
    await session('anon');
    expect(await scalar("select count(*)::int result from public.business_events where id = $1 and classified_listing_id = $2", [event, property])).toBe(1);
    await session('authenticated', seller);
    await db.query("select public.classified_owner_status($1,'sold')", [property]);
    await session('anon');
    expect(await detail(property)).toBe(1);
    expect(await featured('Ottumwa','IA')).not.toContain(property);
    expect(await scalar('select count(*)::int result from public.business_events')).toBe(0);
    await session('authenticated', admin);
    await moderate(vehicle, null, null, true);
    await session('anon');
    expect(await detail(vehicle)).toBe(0);
  });

  it('counts validated engagement, deduplicates reports and keeps launch fees disabled', async () => {
    await session('service_role');
    await db.query("select public.classified_track($1,'view',$2,'IA')", [property, 'a'.repeat(64)]);
    await db.query("select public.classified_track($1,'view',$2,'IA')", [property, 'a'.repeat(64)]);
    await session('authenticated', seller);
    expect(await scalar('select total::int result from public.classified_owner_stats($1)', [property])).toBe(1);
    expect(await scalar('select public.classified_owner_credit_balance()::int result')).toBe(0);
    await session('authenticated', other);
    await db.query("select public.classified_report($1,'Duplicate or misleading ad')", [property]);
    await db.query("select public.classified_report($1,'Duplicate or misleading ad')", [property]);
    expect(await scalar('select count(*)::int result from public.classified_owner_stats($1)', [property])).toBe(0);
    await session('authenticated', admin);
    expect(await scalar('select count(*)::int result from public.classified_reports')).toBe(1);
    await expect(db.exec('update public.classified_settings set fees_enabled=true')).rejects.toThrow('check constraint');
    await expect(db.query("select public.classified_admin_credit($1,1000,'payment-1')", [seller])).rejects.toThrow('disabled');
  });

  it('uses approved advertising credits atomically and charges no fee for an active edit', async () => {
    await session('authenticated', admin);
    await db.exec("update public.classified_settings set fees_enabled=true,billing_review_reference='Test legal review',free_listings=0,featured_cents=300");
    await expect(moderate(vehicle)).rejects.toThrow('authorize');
    await session('authenticated', seller);
    await db.query('select public.classified_authorize_ad($1,100,0,7,300)', [vehicle]);
    await session('authenticated', admin);
    await expect(moderate(vehicle)).rejects.toThrow('insufficient listing credit');
    await db.query("select public.classified_admin_credit($1,1000,'payment-1')", [seller]);
    await expect(db.query("select public.classified_admin_credit($1,1000,'payment-1')", [seller])).rejects.toThrow('duplicate key');
    await moderate(vehicle);
    await moderate(vehicle, null, 7);
    await session('authenticated', seller);
    expect(await scalar('select public.classified_owner_credit_balance()::int result')).toBe(600);
    await save({ ...fixtures.vehicle, title: 'Updated pickup' }, vehicle);
    await session('authenticated', admin);
    await moderate(vehicle);
    await session('authenticated', seller);
    expect(await scalar('select public.classified_owner_credit_balance()::int result')).toBe(600);
  });
  it('accepts 24 property photos and eight new vehicle photos, preserving older galleries', async () => {
    const photos = (count: number) => Array.from({ length: count }, (_, index) => `https://example.com/photo-${index}.jpg`);
    await session('authenticated', seller);
    const legacy = await save({ ...fixtures.vehicle, photos: photos(12) });
    await db.exec('reset role');
    await db.exec(await readFile(new URL('../supabase/migrations/20261203162105_classified_photo_limits.sql', import.meta.url), 'utf8'));
    await session('authenticated', seller);

    const largeProperty = await save({ ...fixtures.property, photos: photos(24) });
    const newVehicle = await save({ ...fixtures.vehicle, photos: photos(8) });
    await expect(save({ ...fixtures.property, photos: photos(25) })).rejects.toThrow('classified_listings_photos_check');
    await expect(save({ ...fixtures.vehicle, photos: photos(9) })).rejects.toThrow('up to 8 photos');
    await expect(save({ ...fixtures.vehicle, photos: photos(9) }, legacy)).rejects.toThrow('up to 8 photos');
    await save({ ...fixtures.vehicle, photos: photos(12), title: 'Older pickup gallery' }, legacy);
    for (const [id, count] of [[largeProperty, 24], [newVehicle, 8], [legacy, 12]]) {
      expect(await scalar('select cardinality(photos) result from public.classified_listings where id = $1', [id])).toBe(count);
    }
    await save({ ...fixtures.vehicle, photos: photos(8) }, legacy);
    await expect(save({ ...fixtures.vehicle, photos: photos(12) }, legacy)).rejects.toThrow('up to 8 photos');
  });

  it('keeps homes, rentals and cars open to private owners without bypassing moderation, fees or ownership', async () => {
    await db.exec(`reset role;
      create table public.b2b_businesses(owner_user_id uuid, created_at timestamptz);
      create function public.has_directory_powerhouse(uuid) returns boolean language sql stable as $$ select false $$;
      create table public.business_entitlements(owner_user_id uuid, status text, period_end timestamptz, plan_slug text, max_listings int);
    `);
    for (const migration of [
      '20261206000300_business_classified_entitlements.sql',
      '20261211155000_free_standard_property_listings.sql',
      '20261217160353_private_owner_classified_listings.sql',
    ]) await db.exec(await readFile(new URL('../supabase/migrations/' + migration, import.meta.url), 'utf8'));
    await db.exec(`insert into public.b2b_businesses values ('${other}', now() - interval '1 day');`);
    await session('authenticated', other);
    const privateFields = { private_owner: true, owner_attestation: true, agent_name: 'Owner Contact' };
    const home = { ...fixtures.property, ...privateFields, category: 'homes', title: 'Owner listed home', details: { bedrooms: '3' } };
    await expect(save({ ...home, owner_attestation: false })).rejects.toThrow('Confirm you own');
    await expect(save({ ...home, private_owner: false })).rejects.toThrow('verification');
    const homeId = await save(home);
    const rentalId = await save({ ...home, title: 'Owner listed rental', category: 'rentals', details: { price_type: 'Lease' } });
    const carId = await save({ ...fixtures.vehicle, ...privateFields, category: 'cars' });
    await expect(save({ ...home, private_owner: false }, homeId)).rejects.toThrow('cannot switch');
    await expect(db.query('select public.classified_authorize_ad($1,100,0,7,300)', [carId])).rejects.toThrow('free');
    const ids = [homeId, rentalId, carId];
    await session('authenticated', seller);
    await expect(save(home, homeId)).rejects.toThrow('unavailable');
    await expect(moderate(homeId)).rejects.toThrow('Admin access');
    await session('anon');
    for (const id of ids) expect(await detail(id)).toBe(0);
    await session('authenticated', admin);
    for (const id of ids) await moderate(id);
    await expect(moderate(carId, null, 7)).rejects.toThrow('paid upgrades');
    await session('anon');
    for (const id of ids) {
      expect(await detail(id)).toBe(1);
      expect(await scalar('select business_name result from public.classified_detail($1)', [id])).toBe('Private owner');
      expect(await scalar('select external_url || test_drive_url result from public.classified_detail($1)', [id])).toBe('');
    }
    await session('authenticated', other);
    expect(await scalar('select public.classified_owner_credit_balance()::int result')).toBe(0);
    expect(await scalar('select count(*)::int result from public.classified_verifications')).toBe(0);
    await db.query("select public.classified_owner_status($1,'sold')", [carId]);
    await session('anon');
    expect(await scalar('select availability result from public.classified_detail($1)', [carId])).toBe('sold');
  });

});
