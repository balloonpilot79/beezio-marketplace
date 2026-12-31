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
  // Simulate Supabase's automatic broad table grants at creation; the old
  // grant-column UPDATE does not subtract a table-level UPDATE grant.
  await db.exec("alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;");
  await db.exec(readFileSync('supabase/migrations/20261231152800_advertising_inquiries.sql','utf8'));
  await db.exec("insert into auth.users values ('88888888-8888-4888-8888-888888888888'); insert into public.business_advertising_inquiries(id,owner_user_id,contact_email,business_name,scope,starts_on,ends_on,budget) values ('99999999-9999-4999-8999-999999999999','88888888-8888-4888-8888-888888888888','prior@example.invalid','Prior request','national',current_date,current_date,'undecided');");
  await db.exec(readFileSync('supabase/migrations/20261231161500_advertising_inquiry_preferences.sql','utf8'));
  const before = await db.query("select has_table_privilege('service_role','public.business_advertising_inquiries','UPDATE') as broad_update, has_table_privilege('service_role','public.business_advertising_inquiries','DELETE') as broad_delete, has_table_privilege('service_role','public.business_advertising_inquiries','TRUNCATE') as broad_truncate");
  expect(before.rows).toEqual([{broad_update:true,broad_delete:true,broad_truncate:true}]);
  // Stronger regression: existing direct column grant and function grant
  // option must also be removed. No hosted schema or data is touched.
  await db.exec("grant update(notes) on public.business_advertising_inquiries to service_role, authenticated; grant execute on function public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb) to service_role with grant option;");
  await db.exec(readFileSync('supabase/migrations/20261231190000_advertising_inquiry_effective_privileges.sql','utf8'));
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
  it('resets effective automatic grants and restores only the exact service-role ACL',async()=>{
    const table='public.business_advertising_inquiries';
    const fn='public.submit_business_advertising_inquiry(uuid,uuid,text,jsonb)';
    for(const role of ['anon','authenticated','service_role']){
      const allowed=role==='service_role';
      for(const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']){
        const result=await db.query<{granted:boolean}>("select has_table_privilege($1::name,$2::text,$3::text) as granted",[role,table,privilege]);
        expect(result.rows[0].granted,role+' '+privilege).toBe(allowed&&['SELECT','INSERT'].includes(privilege));
      }
      for(const column of ['id','owner_user_id','contact_email','business_name','website','scope','city','state','radius_miles','starts_on','ends_on','budget','notes','status','created_at','updated_at','reviewed_by','package_key','repeat_interest']){
        const result=await db.query<{granted:boolean}>("select has_column_privilege($1::name,$2::text,$3::text,'UPDATE') as granted",[role,table,column]);
        expect(result.rows[0].granted,role+' UPDATE '+column).toBe(allowed&&['status','updated_at','reviewed_by'].includes(column));
      }
      const fnPerm=await db.query<{exec:boolean; grant_option:boolean}>("select has_function_privilege($1::name,$2::text,'EXECUTE') as exec, has_function_privilege($1::name,$2::text,'EXECUTE WITH GRANT OPTION') as grant_option",[role,fn]);
      expect(fnPerm.rows).toEqual([{exec:allowed,grant_option:false}]);
    }
    // An unrelated table created after correction still receives fixture
    // defaults: the migration did not modify global role/default grants.
    await db.exec("create table public.unrelated_qa_default_grants(id integer)");
    expect((await db.query("select has_table_privilege('service_role','public.unrelated_qa_default_grants','DELETE') as granted")).rows).toEqual([{granted:true}]);
  });
  it('denies arbitrary UPDATE, DELETE and TRUNCATE even under BYPASSRLS service_role',async()=>{
    const prior='99999999-9999-4999-8999-999999999999';
    await db.exec('set role service_role');
    try {
      await expect(db.query("update public.business_advertising_inquiries set owner_user_id=$1 where id=$2",[other,prior])).rejects.toThrow('permission denied');
      await expect(db.query("update public.business_advertising_inquiries set notes='changed' where id=$1",[prior])).rejects.toThrow('permission denied');
      await expect(db.query("update public.business_advertising_inquiries set package_key='daily_deal' where id=$1",[prior])).rejects.toThrow('permission denied');
      await expect(db.query("delete from public.business_advertising_inquiries where id=$1",[prior])).rejects.toThrow('permission denied');
      await expect(db.exec('truncate public.business_advertising_inquiries')).rejects.toThrow('permission denied');
      await db.query("update public.business_advertising_inquiries set status='reviewing',updated_at=now(),reviewed_by=$1 where id=$2",[owner,prior]);
      expect((await db.query("select status,business_name,reviewed_by from public.business_advertising_inquiries where id=$1",[prior])).rows)
        .toEqual([{status:'reviewing',business_name:'Prior request',reviewed_by:owner}]);
    } finally {await db.exec('reset role');}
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
