import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const referrer = '20000000-0000-4000-8000-000000000001';
const pending = '30000000-0000-4000-8000-000000000001';
const available = '30000000-0000-4000-8000-000000000002';
const batch = 'TEST-BATCH-00001';

it('releases funds only after the hold and blocks repeat sends or payouts after reversal', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select '${referrer}'::uuid $$;
      create table public.platform_settings(id smallint,referral_commissions_enabled bool);
      insert into public.platform_settings values(1,true);
      create table public.paypal_accounts(user_id uuid,paypal_email text,role text,is_verified bool);
      insert into public.paypal_accounts values('${referrer}','referrer@example.test','AFFILIATE',false);
      create table public.affiliate_ledger(id uuid primary key,referrer_user_id uuid,referrer_profile_id uuid,
        commission_cents integer, status text,available_at timestamptz,reversed_at timestamptz);
      insert into public.affiliate_ledger values
        ('${pending}','${referrer}','${referrer}',750,'earned',now()+interval '2 days',null),
        ('${available}','${referrer}','${referrer}',1450,'earned',now()-interval '1 day',null);
    `);
    await db.exec(readFileSync('supabase/migrations/20261206000500_business_referral_payout_reconciliation.sql','utf8'));
    const reserve = async () => (await db.query('select * from public.b2b_reserve_commission_payout()')).rows;
    expect(await reserve()).toEqual([]);
    await db.exec('update public.paypal_accounts set is_verified=true');
    expect(await reserve()).toEqual([{ ledger_id:available, recipient:'referrer@example.test',amount_cents:1450 }]);
    expect(await reserve()).toEqual([]);
    expect((await db.query("select b2b_payout_can_send($1) as ready",[available])).rows).toEqual([{ready:true}]);
    await db.query("select b2b_set_payout_status($1,'submitted',$2)",[available,batch]);
    expect((await db.query('select * from b2b_payout_queue()')).rows).toEqual([{ledger_id:available,provider_batch_id:batch,amount_cents:1450}]);
    await db.query("select b2b_set_payout_status($1,'paid','MISMATCH-0000')",[available]);
    expect((await db.query('select status from affiliate_ledger where id=$1',[available])).rows).toEqual([{status:'earned'}]);
    await db.query("select b2b_set_payout_status($1,'paid',$2)",[available,batch]);
    expect((await db.query('select status from affiliate_ledger where id=$1',[available])).rows).toEqual([{status:'paid'}]);
    await db.exec(`update affiliate_ledger set status='reversed',reversed_at=now() where id='${available}';
      update affiliate_ledger set available_at=now()-interval '1 day' where id='${pending}'`);
    expect((await db.query('select * from b2b_payout_queue()')).rows).toEqual([]);
    expect(await reserve()).toEqual([]);
    await db.exec('set role authenticated');
    await expect(db.query('select * from public.b2b_reserve_commission_payout()')).rejects.toThrow(/permission denied/);
  } finally { await db.close(); }
}, 15_000);
