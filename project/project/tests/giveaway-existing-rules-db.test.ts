import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
describe('existing giveaway rules database behavior (local only)',()=>{
 it('keeps verified eligibility, distinct action, ten-second cooldown, idempotent ticket and equal-weight draw',async()=>{
  const db=new PGlite();const user='10000000-0000-4000-8000-000000000001',admin='20000000-0000-4000-8000-000000000002',event=(n:number)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const rules='Existing approved rules unchanged';
  const sql=async(q:string,p:any[]=[])=>db.query(q,p);
  const prepare=(n:number,source='free_entry',target:string|null=null,session='session',challenge='proof'+n)=>sql('select public.beezio_giveaway_prepare($1,$2,$3,$4,$5,$6,$7)',[user,session,event(n),source,target,challenge,'permit'+n]);
  const complete=(n:number,completion='free_entry',session='session')=>sql('select public.beezio_giveaway_complete($1,$2,$3,$4) as ticket',[user,session,'permit'+n,completion]);
  try{
   await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
   await db.exec(readFileSync('supabase/migrations/20261218_beezio_discover_giveaway.sql','utf8'));
   await db.exec(readFileSync('supabase/migrations/20261218_beezio_discover_giveaway_verification.sql','utf8'));
   await sql("update beezio_giveaway_campaign set state='scheduled',starts_at=now()-interval '1 day',ends_at=now()-interval '1 day'+interval '720 hours',rules=$1",[rules]);
   const target='deal:orlando-fl:sushi-saint-bites';
   await sql('insert into beezio_giveaway_targets(id,title,url) values ($1,$2,$3)',[target,'Sushi Saint','https://beezio.co/directory/fl/orlando/deals/sushi-saint-bites']);
   await db.exec('set role authenticated');
   await expect(prepare(1)).rejects.toThrow(/permission denied/);
   await db.exec('reset role; set role service_role');
   await expect(prepare(1)).rejects.toThrow(/not_open_or_eligible/);
   await sql('select public.beezio_giveaway_accept($1,$2,$3,$4)',[user,'verified@example.invalid','Test entrant',rules]);
   await prepare(1);await expect(complete(1,'native_share')).rejects.toThrow(/invalid_completion/);
   await expect(complete(1,'free_entry','other-session')).rejects.toThrow(/invalid_permit/);
   const first=await complete(1);expect((await complete(1)).rows).toEqual(first.rows);
   await expect(prepare(2,'share',target)).rejects.toThrow(/cooldown/);
   await sql("update beezio_giveaway_tickets set created_at=now()-interval '11 seconds'");
   await expect(prepare(2,'share','invented')).rejects.toThrow(/invalid_target/);
   await expect(prepare(2,'share',target,'session','proof1')).rejects.toThrow(/duplicate key/);
   await prepare(2,'share',target);
   await sql("update beezio_giveaway_permits set canceled=true where permit_hash='permit2'");
   await expect(complete(2,'copy_link')).rejects.toThrow(/not_open_or_permit_expired/);
   await prepare(3,'share',target);const second=await complete(3,'copy_link');
   expect((await sql('select source from beezio_giveaway_tickets order by id')).rows).toEqual([{source:'free_entry'},{source:'share'}]);
   expect(first.rows[0]).not.toEqual(second.rows[0]);
   await sql("update beezio_giveaway_campaign set starts_at=now()-interval '721 hours',ends_at=now()-interval '1 hour'");
   const draw=await sql('select (public.beezio_giveaway_draw_once($1,1)).*',[admin]);
   expect(Number((draw.rows[0] as any).ticket_count)).toBe(2);
   expect(Number((draw.rows[0] as any).winning_ticket)).toBe(Number((second.rows[0] as any).ticket));
   expect((await sql('select (public.beezio_giveaway_draw_once($1,0)).*',[admin])).rows).toEqual(draw.rows);
   await expect(prepare(4)).rejects.toThrow(/not_open_or_eligible/);
  }finally{await db.close();}
 },20000);
});
