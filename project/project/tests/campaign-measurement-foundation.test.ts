import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const placement = '00000000-0000-4000-8000-000000000003';
const otherPlacement = '00000000-0000-4000-8000-000000000004';
const date = (days: number) => "((timezone('UTC', now())::date) - " + days + ')';
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.user_id', true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table public.business_promotions(id uuid primary key, owner_user_id uuid, placement text, starts_at timestamptz, ends_at timestamptz);
    insert into public.business_promotions values
      ('${placement}','${owner}','daily_deal',now()-interval '5 days',now()+interval '1 day'),
      ('${otherPlacement}','${other}','featured',now()-interval '5 days',now()+interval '1 day');
  `);
  await db.exec(readFileSync('docs/sql/campaign-measurement-foundation.sql','utf8'));
});
afterAll(async () => db.close());
const record = (id: string, state: string, impressions: number, clicks: number, revision: number, days = 1, town = '') =>
  db.exec(`select public.record_business_campaign_daily_snapshot('${id}',${date(days)},'${state}','${town}',${impressions},${clicks},${revision})`);
const report = (id: string) => db.query<{r: any}>(`select public.my_business_campaign_report('${id}',${date(30)},${date(1)}) as r`);
describe('campaign daily measurement ownership and coverage', () => {
  it('does not allow anonymous or authenticated writes, direct table reads, or a public report', async () => {
    await db.exec('set role anon');
    await expect(record(placement, 'IA', 2, 1, 1)).rejects.toThrow(/permission denied/);
    await expect(report(placement)).rejects.toThrow(/permission denied/);
    await db.exec(`reset role; set role authenticated; set "test.user_id" = '${owner}';`);
    await expect(record(placement, 'IA', 2, 1, 1)).rejects.toThrow(/permission denied/);
    await expect(db.query('select * from public.business_campaign_daily_metrics')).rejects.toThrow(/permission denied/);
    expect((await report(placement)).rows[0].r).toMatchObject({ measured_dates: 0, editions: [] });
    await expect(report(otherPlacement)).rejects.toThrow(/Campaign report unavailable/);
    await db.exec('reset role');
  });
  it('accepts only trusted completed-window snapshots and makes repeated import idempotent', async () => {
    await db.exec('set role service_role');
    await record(placement,'IA',2,1,1);
    await record(placement,'IA',9,9,1); // repeated revision does not double count or overwrite
    await record(placement,'IA',5,2,2); // corrected final snapshot replaces
    await record(placement,'IA',2,1,1); // stale retry cannot corrupt
    await record(placement,'CA',0,0,1);
    await record(placement,'IL',4,1,1,2);
    await record(placement,'IA',7,3,1,1,'ottumwa');
    await record(placement,'IA',2,0,1,1,'des-moines');
    await record(otherPlacement,'NJ',999,999,1);
    await expect(record(placement,'IA',1,0,1,0)).rejects.toThrow(/Invalid campaign snapshot window/);
    await expect(record(placement,'IA',1,0,1,10)).rejects.toThrow(/Invalid campaign snapshot window/);
    await expect(record(placement,'ZZ',1,0,1)).rejects.toThrow(/check constraint/);
    await expect(record(placement,'US',1,0,1,1,'ottumwa')).rejects.toThrow(/check constraint/);
    await expect(record(placement,'IA',1,0,1,1,'private@invalid')).rejects.toThrow(/check constraint/);
    await expect(record(placement,'IA',-1,0,3)).rejects.toThrow(/check constraint/);
    await db.exec(`reset role; set role authenticated; set "test.user_id" = '${owner}';`);
    expect((await report(placement)).rows[0].r).toMatchObject({
      measured_dates: 2, measured_town_editions:2, towns:[
        {edition_state:'IA',edition_town_key:'ottumwa',impressions:7,clicks:3,measured_dates:1},
        {edition_state:'IA',edition_town_key:'des-moines',impressions:2,clicks:0,measured_dates:1},
      ], editions: [
        { edition_state:'CA', impressions:0, clicks:0, measured_dates:1 },
        { edition_state:'IA', impressions:14, clicks:5, measured_dates:1 },
        { edition_state:'IL', impressions:4, clicks:1, measured_dates:1 },
      ],
    });
    await expect(report(otherPlacement)).rejects.toThrow(/Campaign report unavailable/);
    await db.exec(`set "test.user_id" = '${other}';`);
    expect((await report(otherPlacement)).rows[0].r.editions).toEqual([
      { edition_state:'NJ', impressions:999, clicks:999, measured_dates:1 },
    ]);
    await expect(report(placement)).rejects.toThrow(/Campaign report unavailable/);
    await expect(db.query(`select public.my_business_campaign_report('${otherPlacement}',${date(31)},${date(1)})`)).rejects.toThrow(/up to 30 completed/);
    await db.exec('reset role');
  });
});
