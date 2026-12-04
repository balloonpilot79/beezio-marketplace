begin;

alter table public.directory_business_claims
  add column referrer_profile_id uuid references public.profiles(id);

create table public.directory_membership_referrals (
  id uuid primary key,
  owner_user_id uuid not null references auth.users(id),
  agent_profile_id uuid references public.profiles(id),
  rate_basis_points integer not null default 5000 check (rate_basis_points = 5000),
  paypal_plan_id text not null,
  paypal_subscription_id text unique,
  price_cents integer not null check (price_cents >= 100),
  created_at timestamptz not null default now()
);
create function public.preserve_directory_membership_contract()
returns trigger language plpgsql set search_path='' as $$
begin
  if (new.owner_user_id,new.agent_profile_id,new.rate_basis_points,new.paypal_plan_id,new.price_cents)
    is distinct from (old.owner_user_id,old.agent_profile_id,old.rate_basis_points,old.paypal_plan_id,old.price_cents)
  then raise exception 'Directory membership terms and referral attribution are locked'; end if;
  return new;
end $$;
create trigger preserve_directory_membership_contract before update on public.directory_membership_referrals
  for each row execute function public.preserve_directory_membership_contract();
revoke all on function public.preserve_directory_membership_contract() from public,anon,authenticated;

create table public.directory_membership_payments (
  id uuid primary key default gen_random_uuid(),
  membership_checkout_id uuid not null references public.directory_membership_referrals(id),
  paypal_sale_id text not null unique,
  gross_cents integer not null check (gross_cents >= 100),
  commission_cents integer not null check (commission_cents >= 0 and commission_cents * 2 <= gross_cents),
  charged_at timestamptz not null,
  blocked_at timestamptz,
  reserved_at timestamptz,
  payout_batch_id text unique,
  payout_status text check (payout_status in ('submitting','submitted','paid','review'))
);
create index directory_membership_payments_awaiting_payout on public.directory_membership_payments(charged_at)
  where commission_cents > 0 and blocked_at is null and payout_status is null;

-- A reversal can arrive before PayPal retries delivery of the original sale.
create table public.directory_membership_blocked_sales (
  paypal_sale_id text primary key,
  blocked_at timestamptz not null default clock_timestamp()
);

alter table public.directory_membership_referrals enable row level security;
alter table public.directory_membership_payments enable row level security;
alter table public.directory_membership_blocked_sales enable row level security;
revoke all on public.directory_membership_referrals,public.directory_membership_payments,public.directory_membership_blocked_sales from public,anon,authenticated;
grant select, insert, update on public.directory_membership_referrals,public.directory_membership_payments to service_role;

create function public.record_directory_membership_sale(p_checkout uuid,p_sale text,p_gross integer,p_charged_at timestamptz)
returns uuid language plpgsql set search_path='' as $$
declare membership public.directory_membership_referrals; payment_id uuid; blocked timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_sale,89344));
  select * into strict membership from public.directory_membership_referrals where id=p_checkout for update;
  if p_gross<>membership.price_cents or p_charged_at<membership.created_at-interval '5 minutes'
    or p_charged_at>clock_timestamp()+interval '5 minutes'
    or membership.paypal_subscription_id is null then raise exception 'Invalid directory membership payment'; end if;
  select blocked_at into blocked from public.directory_membership_blocked_sales where paypal_sale_id=p_sale;
  insert into public.directory_membership_payments(membership_checkout_id,paypal_sale_id,gross_cents,commission_cents,charged_at,blocked_at)
    values (membership.id,p_sale,p_gross,case when membership.agent_profile_id is not null then p_gross*membership.rate_basis_points/10000 else 0 end,p_charged_at,blocked)
    on conflict(paypal_sale_id) do nothing returning id into payment_id;
  if payment_id is null then
    select id into strict payment_id from public.directory_membership_payments where paypal_sale_id=p_sale and membership_checkout_id=p_checkout and gross_cents=p_gross;
    return payment_id;
  end if;
  return payment_id;
end $$;

create function public.block_directory_membership_sale(p_sale text)
returns void language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_sale,89344));
  insert into public.directory_membership_blocked_sales(paypal_sale_id) values(p_sale) on conflict do nothing;
  update public.directory_membership_payments set blocked_at=coalesce(blocked_at,clock_timestamp()),
    payout_status=case when payout_status is not null then 'review' else null end
    where paypal_sale_id=p_sale;
end $$;

-- Reserve just one credit at a time. Uncertain sends require reconciliation,
-- allowing the automatic worker to keep processing other subscriptions safely.
create function public.reserve_directory_membership_commission()
returns table(payment_id uuid, recipient text, amount_cents integer)
language plpgsql security definer set search_path='' as $$
declare candidate record;
begin
  select p.id, acct.paypal_email, p.commission_cents into candidate
    from public.directory_membership_payments p join public.directory_membership_referrals a on a.id=p.membership_checkout_id
    join lateral (
      select pa.paypal_email from public.paypal_accounts pa
      where pa.user_id=a.agent_profile_id and pa.is_verified and pa.role::text in ('PARTNER','INFLUENCER')
        and nullif(btrim(pa.paypal_email),'') is not null
      order by pa.role::text='PARTNER' desc limit 1
    ) acct on true
    where p.payout_status is null and p.blocked_at is null and p.commission_cents>0
      and p.charged_at<=clock_timestamp()-interval '336 hours'
      and not exists (
        select 1 from public.directory_membership_payments r join public.directory_membership_referrals ra on ra.id=r.membership_checkout_id
        where ra.agent_profile_id=a.agent_profile_id and r.payout_status='review'
      )
    order by p.charged_at,p.id limit 1 for update of p skip locked;
  if not found then return; end if;
  update public.directory_membership_payments set payout_status='submitting',reserved_at=clock_timestamp()
    where id=candidate.id;
  return query select candidate.id,candidate.paypal_email::text,candidate.commission_cents;
end $$;

revoke all on function public.record_directory_membership_sale(uuid,text,integer,timestamptz),
 public.block_directory_membership_sale(text), public.reserve_directory_membership_commission() from public,anon,authenticated;
grant execute on function public.record_directory_membership_sale(uuid,text,integer,timestamptz),
 public.block_directory_membership_sale(text), public.reserve_directory_membership_commission() to service_role;
grant select,insert on public.directory_membership_blocked_sales to service_role;
commit;
