-- Local SQLite test contract for an optional future edge store (D1-compatible).
-- No production schema or bindings. Only trusted ticket verifier can insert.
create table campaign_daily_budget (
  day text primary key,
  accepted integer not null check (accepted between 0 and 2000)
);
create table campaign_delivery_receipts (
  nonce text not null,
  event text not null check (event in ('impression','click')),
  day text not null,
  promotion_id text not null,
  state text not null,
  town_key text not null,
  expires_at integer not null,
  primary key (nonce,event)
);
create index campaign_receipt_expiry on campaign_delivery_receipts(expires_at);
create table campaign_edition_counts (
  day text not null, promotion_id text not null, state text not null, town_key text not null,
  impressions integer not null check(impressions>=0),
  clicks integer not null check(clicks>=0),
  primary key(day,promotion_id,state,town_key)
);
create trigger campaign_receipt_cap before insert on campaign_delivery_receipts
when coalesce((select accepted from campaign_daily_budget where day=new.day),0)>=2000
begin
  select raise(abort,'campaign daily admission cap');
end;
create trigger campaign_receipt_count after insert on campaign_delivery_receipts
begin
  insert into campaign_daily_budget (day,accepted) values (new.day,1)
    on conflict(day) do update set accepted=accepted+1;
  insert into campaign_edition_counts(day,promotion_id,state,town_key,impressions,clicks)
    values(new.day,new.promotion_id,new.state,new.town_key,new.event='impression',new.event='click')
    on conflict(day,promotion_id,state,town_key) do update
    set impressions=impressions+excluded.impressions,clicks=clicks+excluded.clicks;
end;
