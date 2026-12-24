import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const migration=(name:string)=>readFileSync('supabase/migrations/'+name,'utf8');
const buyer='10000000-0000-4000-8000-000000000001';
const seller='10000000-0000-4000-8000-000000000002';
const old='20000000-0000-4000-8000-000000000001';
const positive='20000000-0000-4000-8000-000000000002';
const free='20000000-0000-4000-8000-000000000003';
it('keeps historical founding capture rules and permits only paid-fee V4 scope',async()=>{
  const db=new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.profiles(id uuid primary key,user_id uuid,role text,primary_role text);
      insert into public.profiles values ('${buyer}','${buyer}','buyer','buyer'),('${seller}','${seller}','seller','seller');
      create table public.user_roles(user_id uuid,role text,is_active bool);
      create table public.influencer_referrals(influencer_profile_id uuid,recruited_profile_id uuid,recruited_role text,created_at timestamptz);
      create function public.resolve_lifetime_affiliate_referrer(uuid,timestamptz) returns uuid language sql as 'select null::uuid';
      create schema beezio_founding_private;
      create table beezio_founding_private.enrollments(profile_id uuid primary key,enrolled_at timestamptz);
      insert into beezio_founding_private.enrollments values ('${seller}','2026-12-01');
      create table public.products(id int primary key,marketplace_pricing_version text,
        constraint products_marketplace_pricing_version_check check (marketplace_pricing_version is null or marketplace_pricing_version = 'marketplace-item-v2'));
      create table public.orders(id uuid primary key,buyer_id uuid,seller_id uuid,marketplace_pricing_version text,
        marketplace_order_processing_cents int,marketplace_buyer_referrer_id uuid,status text default 'created',
        payment_status text default 'unpaid',dispute_status text,fulfillment_method text default 'shipping',
        total_charged numeric,currency text default 'USD',provider_order_id text,provider_capture_id text,paid_at timestamptz,
        payment_provider text default 'PAYPAL',
        constraint orders_marketplace_pricing_version_check check (marketplace_pricing_version is null or marketplace_pricing_version in ('marketplace-item-v2','marketplace-order-v3')),
        constraint marketplace_order_processing_snapshot_check check (case when marketplace_pricing_version = 'marketplace-order-v3'
          then marketplace_order_processing_cents is not null and marketplace_order_processing_cents>=0 else marketplace_order_processing_cents is null end));
      create table public.payout_ledger(order_id uuid,status text);
      create table public.payout_snapshots(order_id uuid,status text);
      create table public.order_money_ledger(order_id uuid,status text);
      grant select,insert,update on public.orders to service_role,authenticated;
    `);
    await db.exec(migration('20261209022200_founding_purchase_attribution.sql'));
    await db.exec(`insert into public.orders(id,buyer_id,seller_id,marketplace_pricing_version,marketplace_order_processing_cents,
      founding_auto_attribution_v1,total_charged,provider_order_id) values
      ('${old}','${buyer}','${seller}','marketplace-order-v3',200,true,45,'old-order')`);
    await db.exec(migration('20261224022000_marketplace_order_sliding_v4.sql'));
    await db.exec(migration('20261224022500_marketplace_v4_founding_scope.sql'));
    const insert=(id:string,fee:number,scope:boolean,provider:string)=>`insert into public.orders
      (id,buyer_id,seller_id,marketplace_pricing_version,marketplace_order_processing_cents,marketplace_v4_fee_cents,
       founding_auto_attribution_v1,total_charged,provider_order_id)
       values ('${id}','${buyer}','${seller}','marketplace-order-v4',100,${fee},${scope},16,'${provider}')`;
    await db.exec('set role service_role');
    await db.exec(insert(positive,225,true,'positive-order'));
    await expect(db.exec(insert(free,0,true,'free-order'))).rejects.toThrow('founding_auto_attribution_order_scope');
    await db.exec(insert(free,0,false,'free-order'));
    const resolve=(id:string,provider:string,capture:string,amount:number)=>db.query(
      'select public.resolve_founding_purchase_attribution($1,$2,$3,$4,$5,$6) as referrer',
      [id,provider,capture,'2026-12-24T12:00:00Z',amount,'USD']);
    await expect(resolve(positive,'positive-order','v4-capture',15)).rejects.toThrow('matching completed PayPal capture');
    expect((await resolve(old,'old-order','old-capture',45)).rows).toEqual([{referrer:seller}]);
    expect((await resolve(positive,'positive-order','v4-capture',16)).rows).toEqual([{referrer:seller}]);
    expect((await resolve(positive,'positive-order','v4-capture',16)).rows).toEqual([{referrer:seller}]);
    expect((await resolve(free,'free-order','free-capture',16)).rows).toEqual([{referrer:null}]);
    await expect(db.exec(`update public.orders set founding_auto_attribution_v1=false where id='${positive}'`)).rejects.toThrow('immutable');
    await db.exec('reset role; set role authenticated');
    await expect(resolve(positive,'positive-order','v4-capture',16)).rejects.toThrow('permission denied');
    await db.exec('reset role');
    expect((await db.query('select capture_id from beezio_founding_private.order_attribution order by capture_id')).rows).toEqual([{capture_id:'old-capture'},{capture_id:'v4-capture'}]);
  } finally { await db.close(); }
},15000);
