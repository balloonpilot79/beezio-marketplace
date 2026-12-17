import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fixtures from './fixtures/daytona-sourced-listings.private.json';
const db=new PGlite();
const admin='00000000-0000-4000-a000-000000000001', owner='00000000-0000-4000-a000-000000000002';
const session=(role:string,id='')=>db.exec(`reset role; set role ${role}; set request.jwt.claim.sub = '${id}';`);
const market=(town='Daytona Beach',state='FL')=>db.query('select * from public.public_sourced_town_listings($1,$2)',[town,state]);
const insert = (item: Record<string,unknown>,published=false,days=0) =>
  db.query<{id:string}>(`insert into public.sourced_town_listings(town,state,category,title,price_cents,price_unit,beds,baths,model_year,make,model,source_name,source_url,checked_on,published)
  values ('Daytona Beach','FL',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,current_date-$12::int,$13) returning id`,
  ['category','title','price_cents','price_unit','beds','baths','model_year','make','model','source_name','source_url'].map(k=>item[k]??null).concat([days,published]));
let draft:string, first:string;
beforeAll(async()=>{
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function public.classified_is_role(text[]) returns boolean language sql stable as $$select auth.uid() = '${admin}'::uuid$$;
    grant usage on schema auth to authenticated;
    insert into auth.users values ('${admin}',now()),('${owner}',now());`);
  await db.exec(await readFile(new URL('../supabase/migrations/20261217162927_sourced_town_listings.sql',import.meta.url),'utf8'));
},20000);
afterAll(()=>db.close());
describe.sequential('sourced town editorial cards',()=>{
  it('lets only admin prepare and publish 5 verified homes, 3 cars and 3 stays; hides drafts and other towns',async()=>{
    await session('authenticated',owner);
    await expect(insert(fixtures[0],true)).rejects.toThrow(/row-level security/);
    await session('authenticated',admin);
    first=(await insert(fixtures[0],true)).rows[0].id;
    await expect(insert(fixtures[0],true)).rejects.toThrow(/duplicate key/);
    for(const f of fixtures.slice(1)) await insert(f,true);
    await insert({category:'rentals',title:'Draft rental',source_name:'Private test',source_url:'https://example.com/draft/'});
    await session('anon');
    await expect(db.query('select * from public.sourced_town_listings')).rejects.toThrow(/permission denied/);
    const counts=(await market()).rows.reduce<Record<string,number>>((c,row:any)=>({...c,[row.category]:(c[row.category]??0)+1}),{});
    expect(counts).toEqual({homes:5,vehicles:3,stays:3});
    expect((await market('Orlando')).rows).toEqual([]);
    expect((await market()).rows.filter((x:any)=>x.category==='stays').every((x:any)=>x.price_cents===null&&x.photo_url===null)).toBe(true);
  });
  it('uses the checked date for expiry and requires documented photo permission',async()=>{
    await session('authenticated',admin);
    const item={category:'rentals',title:'Past rental',source_name:'Private test',source_url:'https://example.com/past/'};
    await expect(insert(item,true,14)).rejects.toThrow('expired');
    await expect(insert(item,true,-1)).rejects.toThrow('future');
    draft=(await insert(item,false,14)).rows[0].id;
    await expect(db.query("update public.sourced_town_listings set photo_url='https://example.com/test.jpg' where id=$1",[draft])).rejects.toThrow('check constraint');
    await db.query('update public.sourced_town_listings set checked_on=current_date,published=true where id=$1',[draft]);
    await session('anon');
    expect((await market()).rows.some((x:any)=>x.id===draft)).toBe(true);
  });
  it('routes claims/removal to admin review only and removes a deleted card from the public feed',async()=>{
    await session('anon');
    await expect(db.query("select public.request_sourced_town_listing($1,'claim','I own this listing')",[first])).rejects.toThrow('permission denied');
    await session('authenticated',owner);
    await db.query("select public.request_sourced_town_listing($1,'claim','I own this listing')",[first]);
    await db.query("select public.request_sourced_town_listing($1,'claim','I own this listing')",[first]);
    await db.query("select public.request_sourced_town_listing($1,'remove','The source says it sold')",[first]);
    expect((await db.query('select * from public.sourced_town_listing_requests')).rows).toHaveLength(0);
    expect((await db.query('delete from public.sourced_town_listings where id=$1 returning id',[first])).rows).toHaveLength(0);
    await session('authenticated',admin);
    expect((await db.query('select * from public.sourced_town_listing_requests')).rows).toHaveLength(2);
    await db.query('delete from public.sourced_town_listings where id=$1',[first]);
    await session('anon');
    expect((await market()).rows.some((x:any)=>x.id===first)).toBe(false);
  });
});
