import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll,beforeAll,expect,it } from 'vitest';
let db:PGlite;
const migration=readFileSync('supabase/migrations/20261220230000_giveaway_email_first.sql','utf8');
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE supabase_auth_admin;
  CREATE SCHEMA beezio_private; CREATE SCHEMA beezio_internal;
  CREATE TABLE public.signup_welcome_jobs(user_id integer PRIMARY KEY);
  CREATE TABLE public.test_users(id integer PRIMARY KEY, email text, email_confirmed_at timestamptz, created_at timestamptz, raw_app_meta_data jsonb);
  `);
 await db.exec(migration);
 await db.exec(`CREATE TRIGGER test_welcome AFTER INSERT ON public.test_users FOR EACH ROW EXECUTE FUNCTION beezio_internal.enqueue_signup_welcome();`);
},30000);
afterAll(async()=>{await db?.close()});
it('only trusts server-owned giveaway buyer metadata for address exception',async()=>{
 const check=async(user:Record<string,unknown>)=>(await db.query<{body:Record<string,unknown>}>('SELECT public.hook_require_signup_address($1::jsonb) AS body',[{user}])).rows[0].body;
 expect(await check({user_metadata:{role:'buyer'},app_metadata:{beezio_giveaway_only:true}})).toEqual({});
 expect(await check({user_metadata:{role:'buyer',beezio_giveaway_only:true}})).toMatchObject({error:{http_code:400}});
 expect(await check({user_metadata:{role:'seller'},app_metadata:{beezio_giveaway_only:true}})).toMatchObject({error:{http_code:400}});
 expect(await check({user_metadata:{role:'buyer'}})).toMatchObject({error:{http_code:400}});
 expect(await check({user_metadata:{street_address:'123 Main St',city:'Ottumwa',state:'IA',zip_code:'52501'}})).toEqual({});
});
it('does not enqueue marketing welcome for verified giveaway-only accounts',async()=>{
 await db.exec(`INSERT INTO public.test_users VALUES (1,'test@example.com',now(),'2026-12-20','{"beezio_giveaway_only":true}'),(2,'other@example.com',now(),'2026-12-20','{}')`);
 expect((await db.query('SELECT user_id FROM public.signup_welcome_jobs')).rows).toEqual([{user_id:2}]);
});
it('does not grant public RPC access, limits repeat email sends and rejects invalid hashes',async()=>{
 const access=await db.query(`SELECT has_function_privilege('anon','public.beezio_reserve_giveaway_email(text,text)','execute') AS anon,has_function_privilege('authenticated','public.beezio_reserve_giveaway_email(text,text)','execute') AS authenticated,has_function_privilege('service_role','public.beezio_reserve_giveaway_email(text,text)','execute') AS service`);
 expect(access.rows[0]).toEqual({anon:false,authenticated:false,service:true});
 const reserve=async(email:string,ip:string)=>(await db.query<{ok:boolean}>('SELECT public.beezio_reserve_giveaway_email($1,$2) AS ok',[email,ip])).rows[0].ok;
 expect(await reserve('notahash','b'.repeat(64))).toBe(false);
 expect(await reserve('a'.repeat(64),'b'.repeat(64))).toBe(true);
 expect(await reserve('a'.repeat(64),'c'.repeat(64))).toBe(false);
 expect(await reserve('c'.repeat(64),'b'.repeat(64))).toBe(true);
});
