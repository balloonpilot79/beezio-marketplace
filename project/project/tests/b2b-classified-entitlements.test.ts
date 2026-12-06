import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const legacy = '10000000-0000-4000-8000-000000000011';
const dealer = '10000000-0000-4000-8000-000000000012';
const agent = '10000000-0000-4000-8000-000000000013';
const fixture = `
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function public.classified_is_role(text[]) returns boolean language sql stable as $$select true$$;
create function public.has_directory_powerhouse(uuid) returns boolean language sql stable as $$select $1 = '${legacy}'::uuid$$;
create table public.b2b_businesses(owner_user_id uuid primary key,created_at timestamptz not null);
create table public.business_entitlements(owner_user_id uuid primary key,plan_slug text,status text,max_listings int,period_end timestamptz);
create table public.classified_verifications(owner_id uuid,kind text,status text);
create table public.classified_listings(
  id uuid primary key default gen_random_uuid(), owner_id uuid,kind text,
  availability text default 'available', moderation text default 'approved',
  expires_at timestamptz default now()+interval '30 days', created_at timestamptz default now()
);
insert into public.classified_verifications values ('${legacy}','property','verified'),
 ('${dealer}','vehicle','verified'),('${dealer}','property','verified'),('${agent}','property','verified');
insert into public.classified_listings(owner_id,kind,created_at) values ('${dealer}','vehicle',now()-interval '2 days');
insert into public.b2b_businesses values ('${dealer}',now()-interval '1 day'),('${agent}',now()-interval '1 day');
insert into public.business_entitlements values
 ('${dealer}','auto_independent','active',35,now()+interval '30 days'),
 ('${agent}','re_agent','active',15,now()+interval '30 days');
`;

it('enforces the new role-specific cap, expires paid reads, and preserves old inventory', async () => {
  const db = new PGlite();
  try {
    await db.exec(fixture);
    await db.exec(readFileSync('supabase/migrations/20261206000300_business_classified_entitlements.sql','utf8'));
    await db.exec(`insert into classified_listings(owner_id,kind) select '${dealer}','vehicle' from generate_series(1,34)`);
    await expect(db.exec(`insert into classified_listings(owner_id,kind) values ('${dealer}','vehicle')`)).rejects.toThrow(/limit \(35\)/);
    await expect(db.exec(`insert into classified_listings(owner_id,kind) values ('${dealer}','property')`)).rejects.toThrow(/active plan/);
    await db.exec(`insert into classified_listings(owner_id,kind) select '${agent}','property' from generate_series(1,15)`);
    await expect(db.exec(`insert into classified_listings(owner_id,kind) values ('${agent}','property')`)).rejects.toThrow(/limit \(15\)/);
    await db.exec(`update business_entitlements set period_end=now()-interval '1 second' where owner_user_id='${dealer}'`);
    const publicRows = await db.query(`select count(*)::int as count from classified_listings l where owner_id='${dealer}' and classified_public(l)`);
    expect(publicRows.rows).toEqual([{count:1}]);
    await db.exec(`set "test.uid"='${legacy}'`);
    expect((await db.query("select classified_inventory_available('property') as eligible")).rows).toEqual([{eligible:true}]);
    await db.exec(`set "test.uid"='${agent}'`);
    expect((await db.query("select classified_inventory_available('vehicle') as eligible")).rows).toEqual([{eligible:false}]);
    await db.exec(`update business_entitlements set plan_slug='re_brokerage',max_listings=null where owner_user_id='${agent}';
      insert into classified_listings(owner_id,kind) values ('${agent}','property')`);
  } finally {
    await db.close();
  }
}, 15_000);
