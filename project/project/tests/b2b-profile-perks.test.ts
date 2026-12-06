import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
const owner = (i: number) => '70000000-0000-4000-8000-' + String(i).padStart(12,'0');

it('enforces paid profile perks and reserves no more than three pins per town and trade', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      create table public.b2b_businesses(owner_user_id uuid primary key,business_type text,business_name text,town text,state text,phone text);
      create table public.business_entitlements(owner_user_id uuid primary key,plan_slug text,status text,period_end timestamptz,max_towns int);
      create table public.b2b_checkouts(id uuid primary key default gen_random_uuid(),
        owner_user_id uuid,product_slug text,kind text,state text,town text,status text,expires_at timestamptz);
      insert into public.b2b_businesses values
        ${[1,2,3,4,5,6].map(i => `('${owner(i)}','local_service','Business ${i}','Ottumwa','IA','6415550000')`).join(',')};
    `);
    await db.exec(readFileSync('supabase/migrations/20261206000600_business_plan_profile_perks.sql','utf8'));
    const profile = async (id: number, trade: string, website: string|null=null, towns: string|null=null) => {
      await db.exec(`set "test.uid"='${owner(id)}'`);
      return db.query('select b2b_update_profile($1,$2,$3,null,null,null,$4::jsonb)',['123 Main St',trade,website,towns]);
    };
    for (let i=1;i<=4;i++) await profile(i, i===2 ? 'TREE--SERVICE' : 'Tree Service');
    await expect(profile(5,'Plumbing','https://example.com')).rejects.toThrow(/active service plan/);
    await db.exec(`insert into public.business_entitlements values
      ('${owner(5)}','verified_pro','active',now()+interval '1 day',1),
      ('${owner(6)}','enterprise_retailer','active',now()+interval '1 day',5)`);
    await profile(5,'Plumbing','https://example.com');
    await expect(profile(5,'Plumbing','javascript:alert(1)')).rejects.toThrow(/HTTPS/);
    await profile(6,'Retail',null,'[{"city":"Pella","state":"IA"}]');
    expect((await db.query("select owner_user_id from b2b_public_additional_town_retailers('Pella','IA')")).rows).toEqual([{owner_user_id:owner(6)}]);
    await expect(profile(6,'Retail',null,'[{"city":"Ottumwa","state":"IA"}]')).rejects.toThrow(/already included/);
    for(let i=1;i<=3;i++) await db.exec(`insert into b2b_checkouts(owner_user_id,product_slug,kind,state,town,status,expires_at)
      values('${owner(i)}','category_sponsor','subscription','IA','Ottumwa','reserved',now()+interval '30 minutes')`);
    await expect(db.exec(`insert into b2b_checkouts(owner_user_id,product_slug,kind,state,town,status,expires_at)
      values('${owner(4)}','category_sponsor','subscription','IA','Ottumwa','reserved',now()+interval '30 minutes')`)).rejects.toThrow(/No pinned/);
    await expect(profile(2,'Mowing')).rejects.toThrow(/locked town and trade/);
    await db.exec(`update b2b_checkouts set status='cancelled' where owner_user_id='${owner(2)}';
      insert into b2b_checkouts(owner_user_id,product_slug,kind,state,town,status,expires_at)
      values('${owner(4)}','category_sponsor','subscription','IA','Ottumwa','reserved',now()+interval '30 minutes')`);
  } finally { await db.close(); }
},15_000);
