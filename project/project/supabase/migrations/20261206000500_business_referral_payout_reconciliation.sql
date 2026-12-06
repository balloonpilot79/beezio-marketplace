-- Provider disbursement only after the existing refund hold and a verified
-- PayPal destination. Unknown/failed sends enter review and are never retried by automation.
begin;
create table public.b2b_payout_attempts (
  ledger_id uuid primary key references public.affiliate_ledger(id),
  amount_cents integer not null check (amount_cents>0),
  status text not null check (status in ('submitting','submitted','paid','review')),
  provider_batch_id text unique check (provider_batch_id ~ '^[A-Z0-9-]{8,80}$'),
  submitted_at timestamptz,
  checked_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.b2b_payout_attempts enable row level security;
revoke all on public.b2b_payout_attempts from public,anon,authenticated,service_role;
grant select on public.b2b_payout_attempts to service_role;

create function public.b2b_payout_queue()
returns table(ledger_id uuid, provider_batch_id text, amount_cents integer)
language plpgsql security definer set search_path='' as $$
begin
  update public.b2b_payout_attempts a set status='review',checked_at=clock_timestamp()
  from public.affiliate_ledger l where l.id=a.ledger_id and
    ((a.status in ('submitting','submitted','paid') and l.status='reversed')
      or (a.status='submitting' and a.created_at<clock_timestamp()-interval '20 minutes'));
  return query select a.ledger_id,a.provider_batch_id,a.amount_cents from public.b2b_payout_attempts a
    where a.status='submitted' order by a.checked_at limit 15;
end
$$;

create function public.b2b_reserve_commission_payout()
returns table(ledger_id uuid, recipient text, amount_cents integer)
language plpgsql security definer set search_path='' as $$
declare candidate record;
begin
  if not exists(select 1 from public.platform_settings p where p.id=1 and p.referral_commissions_enabled) then return; end if;
  select l.id,l.commission_cents,a.paypal_email into candidate
  from public.affiliate_ledger l
  join lateral (
    select pa.paypal_email from public.paypal_accounts pa
    where pa.user_id=l.referrer_profile_id and pa.is_verified and pa.role::text in ('PARTNER','INFLUENCER','AFFILIATE')
      and pa.paypal_email ~ '^[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
    order by case pa.role::text when 'PARTNER' then 0 when 'INFLUENCER' then 1 else 2 end,pa.paypal_email limit 1
  ) a on true
  where l.status='earned' and l.reversed_at is null and l.available_at<=clock_timestamp()
    and l.referrer_user_id is not null and l.referrer_profile_id is not null
    and not exists (select 1 from public.b2b_payout_attempts x where x.ledger_id=l.id)
    and not exists (
       select 1 from public.b2b_payout_attempts x join public.affiliate_ledger y on y.id=x.ledger_id
       where y.referrer_user_id=l.referrer_user_id
         and (x.status in ('submitting','submitted','review') or y.status='reversed'))
  order by l.available_at,l.id limit 1 for update of l skip locked;
  if not found then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    (select l.referrer_user_id::text from public.affiliate_ledger l where l.id=candidate.id),800612));
  if exists (select 1 from public.b2b_payout_attempts x
      join public.affiliate_ledger y on y.id=x.ledger_id
      join public.affiliate_ledger pending on pending.id=candidate.id and y.referrer_user_id=pending.referrer_user_id
      where x.status in ('submitting','submitted','review') or y.status='reversed') then return; end if;
  insert into public.b2b_payout_attempts(ledger_id,amount_cents,status)
    values(candidate.id,candidate.commission_cents,'submitting') on conflict do nothing;
  if found then return query select candidate.id,candidate.paypal_email::text,candidate.commission_cents; end if;
end
$$;

create function public.b2b_payout_can_send(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.b2b_payout_attempts a join public.affiliate_ledger l on l.id=a.ledger_id
  where a.ledger_id=p_id and a.status='submitting' and l.status='earned' and l.reversed_at is null
  and l.available_at<=statement_timestamp());
$$;

create function public.b2b_set_payout_status(p_id uuid,p_status text,p_batch text default null)
returns void language plpgsql security definer set search_path='' as $$
declare earned boolean;
begin
  if p_status not in ('submitted','paid','review') then raise exception 'Invalid payout status'; end if;
  select status='earned' and reversed_at is null into earned from public.affiliate_ledger where id=p_id for update;
  if not found then raise exception 'Payout not found'; end if;
  update public.b2b_payout_attempts a set
    status=case when not earned or a.status='review' then 'review' else p_status end,
    provider_batch_id=coalesce(a.provider_batch_id,p_batch),
    submitted_at=case when p_status='submitted' then coalesce(a.submitted_at,clock_timestamp()) else a.submitted_at end,
    checked_at=clock_timestamp()
  where a.ledger_id=p_id and (p_batch is null or a.provider_batch_id is null or a.provider_batch_id=p_batch)
    and ((p_status='submitted' and a.status in ('submitting','review') and p_batch is not null)
      or (p_status='paid' and a.status='submitted' and p_batch is not null and a.provider_batch_id=p_batch)
      or (p_status='review' and a.status in ('submitting','submitted','review')));
  if found and earned and p_status='paid' then
    update public.affiliate_ledger set status='paid' where id=p_id and reversed_at is null;
  end if;
end
$$;

create or replace function public.b2b_affiliate_earnings()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 select jsonb_build_object(
   'pending_cents',coalesce(sum(l.commission_cents) filter(where l.status='earned'
     and (l.available_at>statement_timestamp() or a.ledger_id is not null)),0),
   'available_cents',coalesce(sum(l.commission_cents) filter(where l.status='earned'
     and l.available_at<=statement_timestamp() and a.ledger_id is null),0),
   'paid_cents',coalesce(sum(l.commission_cents) filter(where l.status='paid'),0)
 ) into result from public.affiliate_ledger l left join public.b2b_payout_attempts a on a.ledger_id=l.id
 where l.referrer_user_id=u;
 return result;
end $$;

revoke all on function public.b2b_payout_queue(),public.b2b_reserve_commission_payout(),public.b2b_payout_can_send(uuid),
 public.b2b_set_payout_status(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.b2b_payout_queue(),public.b2b_reserve_commission_payout(),public.b2b_payout_can_send(uuid),
 public.b2b_set_payout_status(uuid,text,text) to service_role;
commit;
