import {afterAll,beforeAll,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {businessEngagementTarget} from '../src/components/BusinessEngagement';

const db=new PGlite();
const u='00000000-0000-4000-8000-000000000001',v='00000000-0000-4000-8000-000000000002';
const a='store:real-shop', b='store:other-shop', map='ottumwa-ia:node-123';
const save=async (key:string,action:string,user=u)=>(await db.query('select * from public.business_engagement_save($1,$2,$3)',[key,user,action])).rows[0];
const read=async (key:string,member:string|null=null)=>(await db.query('select * from public.business_engagement_counts(array[$1],$2)',[key,member])).rows[0];
beforeAll(async()=>{
 await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema auth;create table auth.users (id uuid primary key);
   insert into auth.users values ('${u}'),('${v}');
   create table public.directory_crm_businesses(source_id text primary key,market text,store_id uuid);
   create table public.store_settings(id uuid primary key,subdomain text,seller_id uuid);
   create table public.profiles(id uuid primary key,user_id uuid);
   create table public.b2b_businesses(owner_user_id uuid primary key);
   create function public.following_profile(owner uuid) returns uuid language sql as
     $$select id from public.profiles where user_id=owner limit 1$$;
   create table public.business_giveaway_claims(id uuid primary key,store_slug text);
   create table public.business_giveaway_campaigns(claim_id uuid primary key,starts_at timestamptz,ends_at timestamptz);
   create table public.beezio_giveaway_campaign(id text primary key,state text,starts_at timestamptz,ends_at timestamptz);
   create table public.beezio_local_share_activity(target_id text,user_id uuid);
   insert into public.beezio_local_share_activity values ('store:old-shop','${u}'),('store:old-shop','${u}'),('event:ignored','${u}');
   insert into public.beezio_giveaway_campaign values ('discover-local','scheduled',now()-interval '1 day',now()+interval '1 day');
   insert into public.store_settings values ('${u}','real-shop','${u}'),('${v}','other-shop','${v}');
   insert into public.profiles values ('${u}','${v}');
   insert into public.b2b_businesses values ('${v}');`);
 await db.exec(readFileSync(new URL('../supabase/migrations/20261220010800_business_engagement.sql',import.meta.url),'utf8'));
},15000);
afterAll(()=>db.close());
it('uses lifetime totals while a national round rolls over or a merchant starts its own round',async()=>{
 expect(await read('store:old-shop')).toMatchObject({shares:1});
 expect(await read(a)).toEqual({key:a,likes:0,shares:0,liked:false});
 await save(map,'like');await save(map,'share');
 await db.exec(`insert into public.directory_crm_businesses values ('node-123','ottumwa-ia','${u}')`);
 expect(await read(a,u)).toMatchObject({likes:1,shares:1,liked:true});
 expect(await save(a,'share')).toMatchObject({likes:1,shares:1});
 expect(await save('profile:'+v,'share',v)).toMatchObject({shares:2});
 await db.exec("update public.beezio_giveaway_campaign set starts_at=now()-interval '1 hour'");
 await save(a,'share');
 expect(await read(map)).toMatchObject({likes:1,shares:2,liked:false});
 await db.exec(`insert into public.business_giveaway_claims values ('${u}','real-shop');
   insert into public.business_giveaway_campaigns values ('${u}',now()-interval '10 minutes',now()+interval '1 day')`);
 await save(map,'share');await save(b,'share');
 expect(await read(a)).toMatchObject({likes:1,shares:2});
 const {rows}=await db.query("select business,scope,count(*)::int from public.business_engagement where scope<>'lifetime' and kind='share' group by 1,2");
 expect(rows).toContainEqual({business:a,scope:'local:'+u,count:1});
 const round=await db.query('select * from public.business_engagement_round_counts($1,array[$2,$3])',['local:'+u,a,b]);
 expect(round.rows).toContainEqual({key:a,likes:0,shares:1,supporters:1});
 expect(round.rows).toContainEqual({key:b,likes:0,shares:0,supporters:0});
 expect(rows.filter((r:any)=>r.business===b&&r.scope.startsWith('local:'))).toHaveLength(0);
 expect(await save(a,'unlike')).toMatchObject({likes:0,shares:2,liked:false});
 await db.exec("update public.business_giveaway_campaigns set ends_at=now()-interval '1 minute'");
 expect(await read(map)).toMatchObject({likes:0,shares:2});
 expect(await read(b)).toMatchObject({shares:1});
});
it('does not grant public access to raw reactions or mutation',async()=>{
 const {rows}=await db.query(`select has_table_privilege('anon','public.business_engagement','SELECT') as raw,
   has_function_privilege('authenticated','public.business_engagement_save(text,uuid,text)','EXECUTE') as write`);
 expect(rows).toEqual([{raw:false,write:false}]);
});
it('canonicalizes storefront and map URLs but excludes other pages and domains',()=>{
 expect(businessEngagementTarget('/store/real-shop?ref=abcdef')).toEqual({key:a});
 expect(businessEngagementTarget('https://beezio.co/directory/ia/ottumwa/node-123?category=restaurants&page=2')).toEqual({key:map,category:'restaurants',page:'2'});
 for(const url of ['https://elsewhere.example/store/real-shop','/directory/ia/ottumwa','/directory/ia/ottumwa/events/node-123','/giveaways','/deals/node-123'])expect(businessEngagementTarget(url)).toBeUndefined();
});
