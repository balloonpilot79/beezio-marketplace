import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

const uid = (n: number) => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');

it('protects first verified signup attribution and keeps old/refund/effective dates separate', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('signup.viewer',true),'')::uuid $$;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb);
      create table public.profiles(id uuid primary key, user_id uuid unique, referral_code text, username text,
        referred_by_affiliate_id uuid references public.profiles(id) on delete set null);
      create table public.user_roles(user_id uuid, role text, is_active boolean);
      create table public.affiliate_store_settings(affiliate_id uuid, subdomain text);
      create function public.fixture_insert_profile() returns trigger language plpgsql as $$ begin
        insert into public.profiles(id,user_id) values(new.id,new.id);return new;end $$;
      create trigger on_auth_user_created_create_profile after insert on auth.users for each row execute function public.fixture_insert_profile();
      grant update, select on public.profiles to authenticated, service_role;
    `);
    await db.query(`insert into auth.users values($1,'verified@public.test',now(),'{}'),($2,'pending@public.test',null,'{}'),
      ($3,'verified2@public.test',now(),'{}'),($4,'legacy@public.test',now(),'{}')`,[uid(1),uid(2),uid(3),uid(4)]);
    await db.query(`insert into user_roles values($1,'affiliate',true),($2,'affiliate',true),($3,'ambassador',true)`,[uid(1),uid(2),uid(3)]);
    await db.query(`update profiles set referral_code='FIRST' where id=$1`,[uid(1)]);
    await db.query(`update profiles set referral_code='SECOND' where id=$1`,[uid(3)]);
    await db.query(`update profiles set referral_code='PENDING' where id=$1`,[uid(2)]);
    await db.query(`update profiles set referred_by_affiliate_id=$1 where id=$2`,[uid(1),uid(4)]);
    await db.query(`insert into affiliate_store_settings values($1,'safe-shop')`,[uid(1)]);
    await db.exec(`
      create schema supabase_functions;
      create schema net;
      create table public.profile_hook_payloads(id bigint generated always as identity primary key,url text,payload jsonb,params jsonb,headers jsonb,timeout integer);
      create table supabase_functions.hooks(hook_table_id oid,hook_name text,request_id bigint);
      create function supabase_functions.http_request() returns trigger language plpgsql as $$ begin return new; end $$;
      create function net.http_post(url text,payload jsonb,params jsonb,headers jsonb,timeout integer)
      returns bigint language sql as $$ insert into public.profile_hook_payloads(url,payload,params,headers,timeout) values(url,payload,params,headers,timeout) returning id $$;
      create trigger "fixture-profile-kit" after insert or update on public.profiles for each row
      execute function supabase_functions.http_request('https://fixture.example.test/never-called','POST','{"Test":"retained"}','{"x":1}','4000');
    `);
    const productionMigration = readFileSync('supabase/migrations/20261205202600_lifetime_affiliate_attribution.sql','utf8');
    // PGlite does not package pgcrypto. Replace only its checksum at the
    // test boundary. Production executes the extension HMAC, not this fixture.
    const pgCryptoHmacBody = /select n\.nspname into strict crypto_schema[\s\S]*?return signature;/;
    expect(productionMigration).toMatch(pgCryptoHmacBody);
    const fixtureMigration=productionMigration.replace('create extension if not exists pgcrypto with schema extensions;','')
      .replace(pgCryptoHmacBody, `select signing_key into strict key_value from beezio_affiliate_private.signing_secret where singleton;
        return encode(sha256(convert_to(payload || key_value, 'UTF8')), 'hex');`);
    await db.exec(fixtureMigration);

    expect((await db.query('select count(*)::int as count from profile_hook_payloads')).rows[0]).toEqual({count:0});

    const token = async (code: string) => (await db.query<{ proof: string | null }>(
      'select public.capture_lifetime_affiliate($1) as proof',[code])).rows[0].proof;
    await db.exec('set role anon');
    const first = await token('first');
    const second = await token('SECOND');
    expect(first?.startsWith(uid(1) + '.')).toBe(true);
    expect(second?.startsWith(uid(3) + '.')).toBe(true);
    expect((await token('safe-shop'))?.startsWith(uid(1) + '.')).toBe(true);
    expect((await token(uid(1)))?.startsWith(uid(1) + '.')).toBe(true);
    expect((await token('BZO' + uid(1).replaceAll('-','')))?.startsWith(uid(1) + '.')).toBe(true);
    expect(await token('PENDING')).toBeNull();
    expect(await token('unsafe.%')).toBeNull();
    await expect(db.query('select public.resolve_lifetime_affiliate_referrer($1)',[uid(1)])).rejects.toThrow(/permission denied/);
    await db.exec('reset role');
    await db.query("insert into affiliate_store_settings values($1,'FIRST')",[uid(3)]);
    await db.exec('set role anon');
    expect(await token('FIRST')).toBeNull(); // Two eligible matches cannot grant anyone credit.
    await db.exec('reset role');
    await db.query("delete from affiliate_store_settings where affiliate_id=$1 and subdomain='FIRST'",[uid(3)]);
    await db.exec(fixtureMigration);
    expect((await db.query('select count(*)::int as count from profile_hook_payloads')).rows[0]).toEqual({count:0});
    expect((await db.query('select beezio_affiliate_private.read_capture($1) as value',[first])).rows[0]).toEqual({value:uid(1)});
    await db.query("select set_config('signup.viewer',$1,false)",[uid(1)]);
    expect(await token('first')).toBeNull();
    await db.query("select set_config('signup.viewer','',false)");

    const enroll = async (n: number, receipt: string | null, previouslyConfirmed = false) => {
      await db.query(`insert into auth.users values($1,$2,case when $3 then now() end,
        jsonb_build_object('lifetime_affiliate_capture',$4::text))`,[uid(n), 'user'+n+'@public.test', previouslyConfirmed, receipt]);
    };
    const resolver = async (n: number, asOf?: string) => (await db.query<{ agent: string | null }>(
      'select public.resolve_lifetime_affiliate_referrer($1' + (asOf ? ',$2' : '') + ') as agent', asOf ? [uid(n),asOf] : [uid(n)])).rows[0].agent;
    const confirm = async (n: number) => db.query('update auth.users set email_confirmed_at=now() where id=$1',[uid(n)]);
    await enroll(5, first);
    expect(await resolver(5)).toBeNull();
    await db.query(`update auth.users set raw_user_meta_data=jsonb_build_object('lifetime_affiliate_capture',$1::text) where id=$2`,[second,uid(5)]);
    await confirm(5);
    expect(await resolver(5)).toBe(uid(1));
    expect(await resolver(5,'2000-01-01')).toBeNull();
    // Confirmation changed only the two attribution fields: no duplicate kit.
    expect((await db.query('select count(*)::int as count from profile_hook_payloads')).rows[0]).toEqual({count:1});
    await db.query('update profiles set username=$1 where id=$2',['visible',uid(5)]);
    const hook=(await db.query<{payload:any;url:string;headers:unknown;params:unknown;timeout:number}>(
      'select payload,url,headers,params,timeout from profile_hook_payloads order by id desc limit 1')).rows[0];
    expect(hook).toMatchObject({url:'https://fixture.example.test/never-called',headers:{Test:'retained'},params:{x:1},timeout:4000});
    expect(hook.payload.record.username).toBe('visible');
    for (const change of [hook.payload.record,hook.payload.old_record]) {
      expect(change).not.toHaveProperty('referred_by_affiliate_id');
      expect(change).not.toHaveProperty('lifetime_affiliate_attributed_at');
    }

    expect(await resolver(4)).toBeNull(); // Legacy profile field did not grant payable attribution.

    // A valid click cannot be added retroactively by editing signup metadata.
    await enroll(6, null);
    await db.query(`update auth.users set raw_user_meta_data=jsonb_build_object('lifetime_affiliate_capture',$1::text) where id=$2`,[second,uid(6)]);
    await confirm(6);
    expect(await resolver(6)).toBeNull();
    await enroll(7, first!.replace(uid(1),uid(3)), true);
    expect(await resolver(7)).toBeNull();
    const past = (await db.query<{ receipt: string }>(`select payload||'.'||beezio_affiliate_private.sign_capture(payload) as receipt
      from (select $1::text||'.'||floor(extract(epoch from now()-interval '91 days'))::bigint::text as payload) v`,[uid(1)])).rows[0].receipt;
    await enroll(8, past, true);
    expect(await resolver(8)).toBeNull();
    await enroll(9, second, true);
    expect(await resolver(9)).toBe(uid(3));
    await enroll(11, null, true);
    await db.query("update profiles set referral_code='BUYER-PUBLIC' where id=$1",[uid(11)]);
    await db.query("insert into user_roles values($1,'buyer',true)",[uid(11)]);
    expect((await token('BUYER-PUBLIC'))?.startsWith(uid(11) + '.')).toBe(true);
    await enroll(10, first);
    await db.query('update user_roles set is_active=false where user_id=$1',[uid(1)]);
    await confirm(10);
    expect(await resolver(10)).toBeNull();

    await db.exec('set role authenticated');
    await expect(db.query('update profiles set referred_by_affiliate_id=$1 where id=$2',[uid(3),uid(5)])).rejects.toThrow(/immutable/);
    await expect(db.query('update profiles set lifetime_affiliate_attributed_at=now() where id=$1',[uid(6)])).rejects.toThrow(/immutable/);
    await db.exec('reset role; set role service_role');
    expect(await resolver(5)).toBe(uid(1)); // Service can read, not rewrite; role changes cannot erase attribution.
    await expect(db.query('update profiles set referred_by_affiliate_id=$1 where id=$2',[uid(3),uid(5)])).rejects.toThrow(/immutable/);
    await db.exec('reset role');
    await db.query('delete from profiles where id=$1',[uid(1)]);
    expect(await resolver(5)).toBeNull();
    expect((await db.query('select count(*)::int as count from profiles where id=$1 and lifetime_affiliate_attributed_at is not null',[uid(5)])).rows[0]).toEqual({count:1});
  } finally {
    await db.close();
  }
}, 20000);
