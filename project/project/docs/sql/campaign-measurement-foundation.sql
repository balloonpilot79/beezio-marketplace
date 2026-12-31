-- REVIEW ONLY: do not run in production until a trusted first-party collector
-- and its quota, abuse, coverage and privacy checks have passed. Not an automatic migration.
begin;

create table public.business_campaign_daily_metrics (
  promotion_id uuid not null references public.business_promotions(id) on delete cascade,
  observed_on date not null,
  edition_state text not null check (edition_state in (
    'US','AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA',
    'ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA',
    'RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY')),
  -- Empty key means an actual state-only or national edition, never a rollup.
  edition_town_key text not null check (
    edition_town_key = '' or (edition_state <> 'US' and length(edition_town_key) between 1 and 80
      and edition_town_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$')),
  impressions integer not null check (impressions between 0 and 100000000),
  clicks integer not null check (clicks between 0 and 100000000),
  revision integer not null check (revision > 0),
  primary key (promotion_id, observed_on, edition_state, edition_town_key)
);
alter table public.business_campaign_daily_metrics enable row level security;
revoke all on public.business_campaign_daily_metrics from public, anon, authenticated, service_role;

-- A trusted server-side final aggregate, not an anonymous event-ingestion RPC.
-- Each day is final in UTC; edition is the page market, not a person's address.
-- A later revision atomically replaces the same snapshot without double-counting.
create function public.record_business_campaign_daily_snapshot(
  p_promotion_id uuid, p_observed_on date, p_edition_state text, p_edition_town_key text,
  p_impressions integer, p_clicks integer, p_revision integer
) returns void language plpgsql security definer set search_path = '' as $$
declare utc_today date := timezone('UTC', now())::date;
begin
  if p_observed_on is null or p_observed_on >= utc_today
     or p_observed_on < utc_today - 90
     or not exists (select 1 from public.business_promotions p
       where p.id = p_promotion_id and p.placement in ('daily_deal','featured')
       and p.starts_at < ((p_observed_on + 1)::timestamp at time zone 'UTC')
       and p.ends_at > (p_observed_on::timestamp at time zone 'UTC')) then
    raise exception 'Invalid campaign snapshot window.' using errcode = '22023';
  end if;
  insert into public.business_campaign_daily_metrics
    (promotion_id, observed_on, edition_state, edition_town_key, impressions, clicks, revision)
    values (p_promotion_id, p_observed_on, p_edition_state, p_edition_town_key, p_impressions, p_clicks, p_revision)
  on conflict (promotion_id, observed_on, edition_state, edition_town_key) do update
    set impressions = excluded.impressions, clicks = excluded.clicks, revision = excluded.revision
    where excluded.revision > business_campaign_daily_metrics.revision;
end;
$$;
revoke all on function public.record_business_campaign_daily_snapshot(uuid,date,text,text,integer,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.record_business_campaign_daily_snapshot(uuid,date,text,text,integer,integer,integer) to service_role;

-- No direct table access, owner supplied by auth.uid(), same error for missing
-- and other businesses' promotions. Only finalized aggregates, max 30 days.
create function public.my_business_campaign_report(p_promotion_id uuid, p_since date, p_until date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.business_promotions p where p.id = p_promotion_id and p.owner_user_id = (select auth.uid())
  ) then
    raise exception 'Campaign report unavailable.' using errcode = '42501';
  end if;
  if p_since is null or p_until is null or p_until < p_since or p_until - p_since > 29
    or p_until >= timezone('UTC', now())::date then
    raise exception 'Select up to 30 completed UTC days.' using errcode = '22023';
  end if;
  with measured as (
    select m.observed_on,m.edition_state,m.edition_town_key,m.impressions,m.clicks from public.business_campaign_daily_metrics m
    where m.promotion_id = p_promotion_id and m.observed_on between p_since and p_until
  ), editions as (
    select edition_state, sum(impressions) as impressions, sum(clicks) as clicks,
      count(distinct observed_on) as measured_dates
    from measured group by edition_state
  ), towns as (
    select edition_state, edition_town_key, sum(impressions) as impressions, sum(clicks) as clicks,
      count(distinct observed_on) as measured_dates
    from measured where edition_town_key <> '' group by edition_state, edition_town_key
  ), top_towns as (
    select * from towns order by impressions desc, clicks desc, edition_state, edition_town_key limit 20
  )
  select jsonb_build_object(
    'promotion_id', p_promotion_id, 'since', p_since, 'until', p_until,
    'measured_dates', (select count(distinct observed_on) from measured),
    'editions', coalesce((select jsonb_agg(to_jsonb(e) order by e.edition_state) from editions e), '[]'::jsonb),
    'measured_town_editions', (select count(*) from towns),
    'towns', coalesce((select jsonb_agg(to_jsonb(t) order by t.impressions desc, t.clicks desc, t.edition_state, t.edition_town_key)
      from top_towns t), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.my_business_campaign_report(uuid,date,date) from public, anon, authenticated, service_role;
grant execute on function public.my_business_campaign_report(uuid,date,date) to authenticated;
commit;
