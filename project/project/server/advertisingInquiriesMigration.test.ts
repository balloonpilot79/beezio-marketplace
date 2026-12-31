import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const req=(n:number)=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0');
const payload={business_name:'Demo business',website:null,scope:'national',city:null,state:null,radius_miles:null,starts_on:new Date().toISOString().slice(0,10),ends_on:new Date().toISOString().slice(0,10),budget:'undecided',notes:'private'};
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); insert into auth.users values ('"+owner+"'),('"+other+"');");
  await db.exec(readFileSync('supabase/migrations/20261231152800_advertising_inquiries.sql','utf8'));
  await db.exec("insert into auth.users values ('88888888-8888-4888-8888-888888888888'); insert into public.business_advertising_inquiries(id,owner_user_id,contact_email,business_name,scope,starts_on,ends_on,budget) values ('99999999-9999-4999-8999-999999999999','88888888-8888-4888-8888-888888888888','prior@example.invalid','Prior request','national',current_date,current_date,'undecided');");
  await db.exec(readFileSync('supabase/migrations/20261231161500_advertising_inquiry_preferences.sql','utf8'));
},30000);
afterAll(async()=>db?.close());
async function submit(id:string,user=owner,details:Record<string,unknown>=payload){
  return db.query('select public.submit_business_advertising_inquiry($1::uuid,$2::uuid,$3,$4::jsonb)',[id,user,'owner@example.com',JSON.stringify(details)]);
}
describe('private advertiser intake schema',()=>{
  it('preserves old requests with backward-compatible preference defaults',async()=>{
    expect((await db.query("select business_name,status,package_key,repeat_interest from public.business_advertising_inquiries where id='99999999-9999-4999-8999-999999999999'")).rows).toEqual([{business_name:'Prior request',status:'submitted',package_key:'undecided',repeat_interest:'one_time'}]);
  });
  it('blocks anonymous and authenticated direct reads, writes and RPC',async()=>{
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      await expect(db.query('select * from public.business_advertising_inquiries')).rejects.toThrow('permission denied');
      await expect(submit(req(1))).rejects.toThrow('permission denied');
      await db.exec('reset role');
    }
  });
  it('server submission is idempotent; request body cannot set ownership, status or paid flags',async()=>{
    await db.exec('set role service_role');
    await submit(req(2),owner,{...payload,status:'closed',owner_user_id:other,charged:true});
    await submit(req(2));
    expect((await db.query('select owner_user_id,status,budget from public.business_advertising_inquiries where id=$1',[req(2)])).rows).toEqual([{owner_user_id:owner,status:'submitted',budget:'undecided'}]);
    await expect(submit(req(2),other)).rejects.toThrow('duplicate key');
    await db.exec('reset role');
  });
  it('max 3 open requests, keeps accounts isolated, status updates cannot edit terms',async()=>{
    await db.exec('set role service_role');
    await submit(req(3));await submit(req(4));
    await expect(submit(req(5))).rejects.toThrow('INQUIRY_LIMIT');
    await submit(req(6),other,{...payload,package_key:'daily_deal',repeat_interest:'monthly_interest',auto_renew:true});
    expect((await db.query('select package_key,repeat_interest from public.business_advertising_inquiries where id=$1',[req(6)])).rows).toEqual([{package_key:'daily_deal',repeat_interest:'monthly_interest'}]);
    await expect(submit(req(8),other,{...payload,package_key:'monthly_business_plan'})).rejects.toThrow('inquiry_package_window_check');
    await expect(db.query("update public.business_advertising_inquiries set repeat_interest='one_time' where id=$1",[req(6)])).rejects.toThrow('permission denied');
    await db.query("update public.business_advertising_inquiries set status='closed' where id=$1",[req(2)]);
    await submit(req(5));
    await expect(db.query("update public.business_advertising_inquiries set budget='50_249' where id=$1",[req(2)])).rejects.toThrow('permission denied');
    await db.exec('reset role');
  });
  it('paginates a 3,000-request synthetic queue in deterministic order',async()=>{
    // Fixture SQL only in isolated in-memory database. This is a correctness check,
    // not an API throughput or production load benchmark.
    await db.exec("insert into auth.users(id) select ('55555555-5555-4555-8555-'||lpad(i::text,12,'0'))::uuid from generate_series(1,3000) i");
    await db.query("insert into public.business_advertising_inquiries(id,owner_user_id,contact_email,business_name,scope,starts_on,ends_on,budget,created_at) select ('66666666-6666-4666-8666-'||lpad(i::text,12,'0'))::uuid,('55555555-5555-4555-8555-'||lpad(i::text,12,'0'))::uuid,'qa@example.invalid','QA synthetic business','national',current_date,current_date,'undecided','2027-01-01'::timestamptz from generate_series(1,3000) i");
    await db.exec('set role service_role');
    const seen=new Set<string>();
    for(let offset=0;offset<3000;offset+=25){
      const result=await db.query<{id:string}>("select id from public.business_advertising_inquiries where status='submitted' and id::text like '66666666-%' order by created_at,id limit 25 offset $1",[offset]);
      expect(result.rows).toHaveLength(25);
      for(const row of result.rows)seen.add(row.id);
    }
    expect(seen.size).toBe(3000);
    await db.exec('reset role');
  },30000);

});
