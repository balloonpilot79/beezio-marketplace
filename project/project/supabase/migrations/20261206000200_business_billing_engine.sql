begin;

create table public.platform_settings (
  id smallint primary key default 1 check (id = 1),
  billing_enabled boolean not null default true,
  paid_boosts_enabled boolean not null default true,
  paid_subscriptions_enabled boolean not null default true,
  paid_daily_deals_enabled boolean not null default true,
  referral_commissions_enabled boolean not null default true
);
insert into public.platform_settings default values;

create table public.subscription_plans (
  plan_slug text primary key,
  business_type text not null check (business_type in ('all','retail','local_service','real_estate','auto')),
  display_name text not null,
  price_cents integer not null check (price_cents >= 0),
  currency text not null default 'USD' check (currency = 'USD'),
  affiliate_commission_bps integer not null check (affiliate_commission_bps between 0 and 5000),
  zero_platform_fee boolean not null default false,
  max_listings integer check (max_listings >= 0),
  max_towns integer not null check (max_towns between 1 and 5),
  weekly_boost_credits integer not null check (weekly_boost_credits >= 0),
  monthly_boost_credits integer not null check (monthly_boost_credits >= 0),
  category_pin_slots integer not null check (category_pin_slots between 0 and 3),
  free_daily_deals boolean not null default false,
  perks jsonb not null check (jsonb_typeof(perks) = 'object')
);

insert into public.subscription_plans(plan_slug,business_type,display_name,price_cents,affiliate_commission_bps,
 zero_platform_fee,max_listings,max_towns,weekly_boost_credits,monthly_boost_credits,category_pin_slots,free_daily_deals,perks)
values
 ('free_directory','all','Free Directory',0,0,false,0,1,0,0,0,false,
  '{"bullets":["Basic town directory listing","Business name, address, phone and category"],"basic_directory":true}'),
 ('verified_pro','local_service','Verified Pro',1900,5000,false,0,1,1,0,0,true,
  '{"bullets":["Website and booking links","Photo gallery and quote requests","One Weekly Boost each paid cycle","Unlimited included Daily Deals"],"website_link":true,"booking_link":true,"photo_gallery":true,"quote_requests":true}'),
 ('category_sponsor','local_service','Category Sponsor',5900,5000,false,0,1,2,0,3,true,
  '{"bullets":["Everything in Verified Pro","Recommended Local Pro placement in your town and trade","Two Weekly Boosts each paid cycle","Unlimited included Daily Deals"],"website_link":true,"booking_link":true,"photo_gallery":true,"quote_requests":true,"category_pin":true}'),
 ('free_seller','retail','Free Seller',0,0,false,null,1,0,0,0,false,
  '{"bullets":["Keep your asking price","Standard marketplace fees are added to the buyer price"],"storefront":true}'),
 ('pro_retailer','retail','Pro Retailer',2900,5000,true,null,1,2,0,0,true,
  '{"bullets":["0% Beezio platform fee; processing and applicable charges still apply","Two Weekly Boosts each paid cycle","Priority town directory placement","Unlimited included Daily Deals"],"storefront":true,"priority_directory":true}'),
 ('enterprise_retailer','retail','Enterprise Retailer',7900,5000,true,null,5,0,2,0,true,
  '{"bullets":["0% Beezio platform fee; processing and applicable charges still apply","Unlimited SKUs across up to five towns","Two Monthly Featured Storefront slots each paid cycle","Unlimited included Daily Deals"],"storefront":true,"monthly_placement":"storefront"}'),
 ('re_agent','real_estate','Real Estate Agent',4900,5000,false,15,1,2,0,0,true,
  '{"bullets":["Up to 15 active property listings","Agent badge after verification","Two Weekly Boosts each paid cycle","Unlimited included Daily Deals"],"verified_agent":true}'),
 ('re_brokerage','real_estate','Real Estate Brokerage',14900,5000,false,null,1,0,2,0,true,
  '{"bullets":["Unlimited office listings","Agent roster page","Two Monthly Town Spotlight banners each paid cycle","Unlimited included Daily Deals"],"office_roster":true,"monthly_placement":"town_spotlight"}'),
 ('auto_independent','auto','Independent Auto Dealer',7900,5000,false,35,1,4,0,0,true,
  '{"bullets":["Up to 35 active vehicles","CSV and inventory feed tools","Four Weekly Vehicle Boosts each paid cycle","Unlimited included Daily Deals"],"inventory_feed":true,"weekly_placement":"vehicle"}'),
 ('auto_franchise','auto','Franchise Auto Dealer',19900,5000,false,null,1,0,4,1,true,
  '{"bullets":["Unlimited vehicles","Top-of-town Automotive category placement","Four Monthly Featured Vehicle slots each paid cycle","Unlimited included Daily Deals"],"top_automotive":true,"monthly_placement":"vehicle"}');

create table public.boost_products (
  product_slug text primary key,
  display_name text not null,
  price_cents integer not null check (price_cents > 0),
  currency text not null default 'USD' check (currency = 'USD'),
  duration_days integer not null check (duration_days between 1 and 30),
  affiliate_commission_bps integer not null check (affiliate_commission_bps between 0 and 5000),
  kind text not null check (kind in ('boost','daily_deal'))
);
insert into public.boost_products(product_slug,display_name,price_cents,duration_days,affiliate_commission_bps,kind)
values ('daily_boost','Daily Boost',400,1,2500,'boost'),('weekend_boost','Weekend Boost (Friday–Sunday)',900,3,2500,'boost'),
 ('weekly_boost','Weekly Boost',1500,7,5000,'boost'),('monthly_boost','Monthly Boost',3900,30,5000,'boost'),
 ('daily_deal_7d','Daily Deal (7 days)',1000,7,5000,'daily_deal');

create table public.b2b_businesses (
 owner_user_id uuid primary key references auth.users(id),
 business_type text not null check (business_type in ('retail','local_service','real_estate','auto')),
 business_name text not null check (length(business_name) between 2 and 150),
 town text not null check (length(town) between 1 and 100),
 state text not null check (state ~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$'),
 phone text not null check (phone ~ '^\+?[0-9]{10,15}$'),
 email text not null check (length(email) between 3 and 254),
 created_at timestamptz not null default now()
);

create table public.b2b_checkouts (
 id uuid primary key default gen_random_uuid(),
 owner_user_id uuid not null references public.b2b_businesses(owner_user_id),
 request_id uuid,
 request_start timestamptz,
 product_slug text not null,
 kind text not null check (kind in ('subscription','boost','daily_deal')),
 business_type text not null,
 town text not null,
 state text not null,
 target text,
 starts_at timestamptz,
 ends_at timestamptz,
 schedule_timezone text not null default 'UTC',
 price_cents integer not null check (price_cents > 0),
 currency text not null default 'USD' check (currency = 'USD'),
 affiliate_commission_bps integer not null check (affiliate_commission_bps between 0 and 5000),
 referrer_profile_id uuid references public.profiles(id) on delete set null,
 referrer_user_id uuid references auth.users(id) on delete set null check (referrer_user_id <> owner_user_id),
 provider_id text unique,
 paypal_plan_id text,
 status text not null default 'reserved' check (status in ('reserved','bound','active','cancelled','suspended','completed','expired')),
 provider_status_at timestamptz,
 capture_started_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp() + interval '30 minutes',
 unique(owner_user_id,request_id),
 check ((kind='subscription' and starts_at is null and ends_at is null) or
        (kind<>'subscription' and starts_at is not null and ends_at>starts_at)),
 check (paypal_plan_id is null or kind='subscription')
);
create index b2b_checkout_owner_status_idx on public.b2b_checkouts(owner_user_id,status,kind);
create unique index b2b_single_live_subscription on public.b2b_checkouts(owner_user_id)
 where kind='subscription' and status in ('reserved','bound','active','suspended');

create table public.business_entitlements (
 owner_user_id uuid primary key references public.b2b_businesses(owner_user_id),
 plan_slug text not null references public.subscription_plans(plan_slug),
 status text not null check (status in ('free','active','cancelled','suspended')),
 zero_platform_fee boolean not null default false,
 max_listings integer check (max_listings >= 0),
 max_towns integer not null check (max_towns between 1 and 5),
 weekly_boost_credits integer not null default 0 check (weekly_boost_credits >= 0),
 monthly_boost_credits integer not null default 0 check (monthly_boost_credits >= 0),
 category_pin_slots integer not null default 0 check (category_pin_slots between 0 and 3),
 free_daily_deals boolean not null default false,
 period_start timestamptz,
 period_end timestamptz,
 checkout_id uuid references public.b2b_checkouts(id),
 last_payment_id text,
 updated_at timestamptz not null default clock_timestamp(),
 check (status<>'active' or (period_start is not null and period_end>period_start and checkout_id is not null))
);
create index b2b_active_entitlements_idx on public.business_entitlements(plan_slug,period_end) where status='active';

create table public.b2b_provider_events (
 event_id text primary key,
 event_type text not null,
 checkout_id uuid references public.b2b_checkouts(id),
 payment_id text,
 created_at timestamptz not null default clock_timestamp()
);
create table public.b2b_reversed_payments (
 payment_id text primary key,
 reversed_at timestamptz not null default clock_timestamp()
);
create table public.b2b_payments (
 payment_id text primary key,
 checkout_id uuid not null references public.b2b_checkouts(id),
 owner_user_id uuid not null references public.b2b_businesses(owner_user_id),
 provider_id text not null,
 gross_cents integer not null check (gross_cents > 0),
 charged_at timestamptz not null,
 reversed_at timestamptz
);
create index b2b_payments_checkout_idx on public.b2b_payments(checkout_id,charged_at desc);
create unique index b2b_only_one_order_capture on public.b2b_payments(provider_id) where provider_id !~ '^I-';

create table public.affiliate_ledger (
 id uuid primary key default gen_random_uuid(),
 referrer_user_id uuid references auth.users(id) on delete set null,
 referrer_profile_id uuid references public.profiles(id) on delete set null,
 payment_id text not null unique references public.b2b_payments(payment_id),
 source text not null check (source in ('subscription','boost','daily_deal')),
 gross_cents integer not null check (gross_cents > 0),
 commission_cents integer not null check (commission_cents > 0 and commission_cents*2<=gross_cents),
 charged_at timestamptz not null,
 available_at timestamptz not null check (available_at>=charged_at+interval '336 hours'),
 status text not null check (status in ('earned','withheld','reversed','paid')),
 reversed_at timestamptz,
 created_at timestamptz not null default clock_timestamp()
);
create index b2b_affiliate_owner_available_idx on public.affiliate_ledger(referrer_user_id,status,available_at);

create table public.b2b_placements (
 id uuid primary key default gen_random_uuid(),
 owner_user_id uuid not null references public.b2b_businesses(owner_user_id),
 town text not null,
 state text not null,
 product_slug text not null references public.boost_products(product_slug),
 target text,
 source_payment_id text unique references public.b2b_payments(payment_id),
 source_checkout_id uuid references public.b2b_checkouts(id),
 entitlement_cycle_start timestamptz,
 starts_at timestamptz not null,
 ends_at timestamptz not null check (ends_at>starts_at),
 status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
 created_at timestamptz not null default clock_timestamp(),
 check ((source_payment_id is not null and entitlement_cycle_start is null)
     or (source_payment_id is null and source_checkout_id is not null and entitlement_cycle_start is not null))
);
create index b2b_placements_live_idx on public.b2b_placements(state,town,starts_at,ends_at) where status='scheduled';

alter table public.platform_settings enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.boost_products enable row level security;
alter table public.b2b_businesses enable row level security;
alter table public.b2b_checkouts enable row level security;
alter table public.business_entitlements enable row level security;
alter table public.b2b_provider_events enable row level security;
alter table public.b2b_reversed_payments enable row level security;
alter table public.b2b_payments enable row level security;
alter table public.affiliate_ledger enable row level security;
alter table public.b2b_placements enable row level security;

revoke all on public.platform_settings,public.subscription_plans,public.boost_products,public.b2b_businesses,
 public.b2b_checkouts,public.business_entitlements,public.b2b_provider_events,public.b2b_reversed_payments,
 public.b2b_payments,public.affiliate_ledger,public.b2b_placements from public,anon,authenticated,service_role;
grant select on public.platform_settings,public.subscription_plans,public.boost_products to anon,authenticated,service_role;
grant select on public.b2b_businesses,public.business_entitlements,public.affiliate_ledger,public.b2b_placements to authenticated,service_role;
grant select on public.b2b_checkouts,public.b2b_payments,public.b2b_provider_events,public.b2b_reversed_payments to service_role;
grant update (billing_enabled,paid_boosts_enabled,paid_subscriptions_enabled,paid_daily_deals_enabled,referral_commissions_enabled)
 on public.platform_settings to authenticated;
create policy b2b_public_settings on public.platform_settings for select using (true);
create policy b2b_admin_update_settings on public.platform_settings for update to authenticated
 using (public.is_beezio_admin()) with check (public.is_beezio_admin());
create policy b2b_public_plans on public.subscription_plans for select using (true);
create policy b2b_public_products on public.boost_products for select using (true);
create policy b2b_read_own_business on public.b2b_businesses for select to authenticated using (owner_user_id=(select auth.uid()));
create policy b2b_read_own_entitlement on public.business_entitlements for select to authenticated using (owner_user_id=(select auth.uid()));
create policy b2b_read_own_commissions on public.affiliate_ledger for select to authenticated using (referrer_user_id=(select auth.uid()));
create policy b2b_read_own_placements on public.b2b_placements for select to authenticated using (owner_user_id=(select auth.uid()));

create function public.b2b_join_free(p_business_type text,p_business_name text,p_town text,p_state text,p_phone text,p_email text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); verified_email text; selected_plan public.subscription_plans; business public.b2b_businesses;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 select email into verified_email from auth.users where id=u and email_confirmed_at is not null;
 if verified_email is null or lower(btrim(p_email)) is distinct from lower(verified_email) then
   raise exception 'Use your verified Beezio email to join' using errcode='42501';
 end if;
 if p_business_type not in ('retail','local_service','real_estate','auto') or p_business_type is null then raise exception 'Unrecognized business type'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,674911));
 insert into public.b2b_businesses(owner_user_id,business_type,business_name,town,state,phone,email)
 values(u,p_business_type,btrim(p_business_name),btrim(p_town),upper(btrim(p_state)),
    regexp_replace(p_phone,'[^0-9+]','','g'),verified_email) on conflict(owner_user_id) do nothing;
 select * into strict business from public.b2b_businesses where owner_user_id=u;
 if business.business_type<>p_business_type then raise exception 'This account already uses another business type'; end if;
 select * into strict selected_plan from public.subscription_plans where plan_slug=case when p_business_type='retail' then 'free_seller' else 'free_directory' end;
 insert into public.business_entitlements(owner_user_id,plan_slug,status,max_listings,max_towns)
 values(u,selected_plan.plan_slug,'free',selected_plan.max_listings,selected_plan.max_towns)
 on conflict(owner_user_id) do nothing;
 return jsonb_build_object('owner_user_id',u,'business_type',business.business_type,'plan_slug',
    (select e.plan_slug from public.business_entitlements e where e.owner_user_id=u),'status',
    (select e.status from public.business_entitlements e where e.owner_user_id=u));
end $$;

create function public.b2b_target_allowed(p_owner uuid,p_business_type text,p_town text,p_state text,p_target text)
returns boolean language sql stable security definer set search_path='' as $$
 select case when p_target is null then true
 when p_target !~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' then false
 when p_business_type in ('auto','real_estate') then exists (
  select 1 from public.classified_listings l where l.id::text=lower(p_target) and l.owner_id=p_owner
  and l.kind=case when p_business_type='auto' then 'vehicle' else 'property' end
  and l.state=p_state and lower(l.city)=lower(p_town) and l.moderation='approved'
  and l.availability='available' and (l.expires_at is null or l.expires_at>statement_timestamp()))
 else exists(select 1 from public.products p where p.id::text=lower(p_target) and (
    p.seller_id=p_owner or exists(select 1 from public.profiles x where x.id=p.seller_id and x.user_id=p_owner)))
 end;
$$;

create function public.b2b_public_checkout(p_row public.b2b_checkouts)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',p_row.id,'price_cents',p_row.price_cents,'currency',p_row.currency,
 'product_slug',p_row.product_slug,'kind',p_row.kind,'business_type',p_row.business_type,'provider_id',p_row.provider_id,
 'status',p_row.status,'starts_at',p_row.starts_at,'ends_at',p_row.ends_at,'paypal_plan_id',p_row.paypal_plan_id);
$$;

create function public.b2b_slot_window(p_product text,p_days integer,p_requested timestamptz,p_timezone text)
returns table (starts_at timestamptz,ends_at timestamptz)
language plpgsql stable set search_path='' as $$
declare now_at timestamptz:=statement_timestamp(); local_midnight timestamp;
begin
 if p_timezone is null or length(p_timezone)>64 or not exists(select 1 from pg_timezone_names where name=p_timezone)
 then raise exception 'Select a valid placement time zone'; end if;
 if p_product='weekend_boost' then
   if p_requested is null then
     local_midnight:=date_trunc('week',now_at at time zone p_timezone)+interval '4 days';
     if (local_midnight at time zone p_timezone)<now_at then local_midnight:=local_midnight+interval '7 days'; end if;
   else
     local_midnight:=p_requested at time zone p_timezone;
     if extract(isodow from local_midnight)<>5 or local_midnight<>date_trunc('day',local_midnight) then
       raise exception 'A Weekend Boost starts on Friday at local midnight';
     end if;
   end if;
   starts_at:=local_midnight at time zone p_timezone;
   ends_at:=(local_midnight+interval '3 days') at time zone p_timezone;
 else
   starts_at:=coalesce(p_requested,now_at);
   -- Non-weekend boosts advertise exact elapsed 24-hour units.
   ends_at:=starts_at+p_days*interval '24 hours';
 end if;
 if starts_at<now_at-interval '2 minutes' or starts_at>now_at+interval '90 days' then
   raise exception 'Select a start time in the next 90 days';
 end if;
 return next;
end $$;

create function public.b2b_reserve_checkout(
 p_user uuid,p_product text,p_kind text,p_target text default null,p_starts_at timestamptz default null,
 p_request_id uuid default null,p_timezone text default 'UTC')
returns jsonb language plpgsql security definer set search_path='' as $$
declare settings public.platform_settings; business public.b2b_businesses; plan public.subscription_plans;
 product public.boost_products; contract public.b2b_checkouts; cents integer; commission integer;
 affiliate_profile uuid; affiliate_user uuid; slot_start timestamptz; slot_end timestamptz;
begin
 if p_user is null then raise exception 'Sign in first' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,674911));
 select * into strict business from public.b2b_businesses where owner_user_id=p_user;
 select * into strict settings from public.platform_settings where id=1;
 if not settings.billing_enabled or p_kind is null or not (case p_kind when 'subscription' then settings.paid_subscriptions_enabled
    when 'boost' then settings.paid_boosts_enabled when 'daily_deal' then settings.paid_daily_deals_enabled else false end) then
   raise exception 'This checkout is unavailable';
 end if;
 if p_request_id is not null then
   select * into contract from public.b2b_checkouts where owner_user_id=p_user and request_id=p_request_id;
   if found then
     if (contract.product_slug,contract.kind,contract.target,contract.request_start,contract.schedule_timezone)
       is distinct from (p_product,p_kind,p_target,p_starts_at,p_timezone) then raise exception 'Request already used with different checkout details'; end if;
     if contract.status in ('reserved','bound') and contract.expires_at<clock_timestamp()
         and (contract.provider_id is null or contract.kind<>'subscription') then raise exception 'Checkout quote expired'; end if;
     return public.b2b_public_checkout(contract);
   end if;
 end if;
 if p_kind='subscription' then
   select * into strict plan from public.subscription_plans where plan_slug=p_product and business_type=business.business_type and price_cents>0;
   if p_target is not null or p_starts_at is not null then raise exception 'A subscription cannot purchase a placement'; end if;
   -- Do not allow new billing on top of a previously sold or pending legacy PayPal subscription.
   if exists(select 1 from public.directory_memberships m join public.profiles p on p.id=m.owner_profile_id
     where p.user_id=p_user and (m.stripe_subscription_id is not null
       or (m.paypal_subscription_id is not null and upper(coalesce(m.paypal_status,'')) not in ('CANCELLED','EXPIRED')))) then
     raise exception 'Manage your existing business membership before starting a new subscription';
   end if;
   update public.b2b_checkouts set status='expired' where owner_user_id=p_user and kind='subscription' and status='reserved'
      and provider_id is null and expires_at<clock_timestamp();
   if exists(select 1 from public.b2b_checkouts where owner_user_id=p_user and kind='subscription' and status in ('reserved','bound','active','suspended')) then
     raise exception 'Finish or cancel your current business subscription first';
   end if;
   cents:=plan.price_cents; commission:=plan.affiliate_commission_bps;
 else
   select * into strict product from public.boost_products where product_slug=p_product and kind=p_kind;
   if not public.b2b_target_allowed(p_user,business.business_type,business.town,business.state,p_target) then
     raise exception 'This placement requires your own active listing' using errcode='42501'; end if;
   if p_kind='daily_deal' and exists(select 1 from public.business_entitlements where owner_user_id=p_user
      and status='active' and period_end>clock_timestamp() and free_daily_deals) then
     raise exception 'Daily Deals are included in your plan. Schedule an included placement instead.';
   end if;
   select w.starts_at,w.ends_at into strict slot_start,slot_end
    from public.b2b_slot_window(product.product_slug,product.duration_days,p_starts_at,p_timezone) w;
   cents:=product.price_cents; commission:=product.affiliate_commission_bps;
 end if;
 affiliate_profile:=public.resolve_lifetime_affiliate_referrer(p_user,clock_timestamp());
 if affiliate_profile is not null then
   affiliate_user:=beezio_affiliate_private.eligible_referrer(affiliate_profile);
   if affiliate_user is null or affiliate_user=p_user then affiliate_profile:=null; affiliate_user:=null; end if;
 end if;
 insert into public.b2b_checkouts(owner_user_id,request_id,request_start,product_slug,kind,business_type,town,state,target,
  starts_at,ends_at,schedule_timezone,price_cents,affiliate_commission_bps,referrer_profile_id,referrer_user_id)
 values(p_user,p_request_id,p_starts_at,p_product,p_kind,business.business_type,business.town,business.state,p_target,
  slot_start,slot_end,p_timezone,cents,commission,affiliate_profile,affiliate_user) returning * into contract;
 return public.b2b_public_checkout(contract);
end $$;

create function public.b2b_bind_checkout(p_checkout uuid,p_user uuid,p_provider_id text,p_paypal_plan_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.b2b_checkouts;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,674911));
 select * into strict c from public.b2b_checkouts where id=p_checkout and owner_user_id=p_user for update;
 if (c.kind='subscription' and (coalesce(p_provider_id,'') !~ '^I-[A-Z0-9]{8,30}$' or coalesce(p_paypal_plan_id,'') !~ '^P-[A-Z0-9]{8,45}$'))
    or (c.kind<>'subscription' and (coalesce(p_provider_id,'') !~ '^[A-Z0-9]{10,40}$' or p_paypal_plan_id is not null)) then
   raise exception 'Invalid PayPal checkout identifiers'; end if;
 if c.provider_id is not null then
  if (c.provider_id,c.paypal_plan_id) is distinct from (p_provider_id,p_paypal_plan_id) then raise exception 'The checkout is already bound'; end if;
  return public.b2b_public_checkout(c);
 end if;
 if c.status<>'reserved' or c.expires_at<clock_timestamp() then raise exception 'Checkout quote expired'; end if;
 update public.b2b_checkouts set provider_id=p_provider_id,paypal_plan_id=p_paypal_plan_id,status='bound' where id=p_checkout returning * into c;
 return public.b2b_public_checkout(c);
end $$;

create function public.b2b_authorize_capture(p_checkout uuid,p_user uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.b2b_checkouts; s public.platform_settings;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,674911));
 select * into strict c from public.b2b_checkouts where id=p_checkout and owner_user_id=p_user for update;
 if c.kind='subscription' or c.provider_id is null then raise exception 'Not a one-time order'; end if;
 if c.status='completed' then return true; end if;
 -- A prior authorized PayPal request may need a retry after its response was lost.
 if c.capture_started_at is not null then return true; end if;
 if c.status<>'bound' or c.expires_at<clock_timestamp() or c.ends_at<=clock_timestamp() then
   raise exception 'Checkout quote or placement has expired';
 end if;
 select * into strict s from public.platform_settings where id=1;
 if not s.billing_enabled or (c.kind='boost' and not s.paid_boosts_enabled)
     or (c.kind='daily_deal' and not s.paid_daily_deals_enabled) then raise exception 'Purchases are paused'; end if;
 if c.kind='daily_deal' and exists(select 1 from public.business_entitlements where owner_user_id=p_user
    and status='active' and period_end>clock_timestamp() and free_daily_deals) then
   raise exception 'Daily Deals are included with your plan';
 end if;
 if not public.b2b_target_allowed(p_user,c.business_type,c.town,c.state,c.target) then raise exception 'Listing unavailable'; end if;
 update public.b2b_checkouts set capture_started_at=clock_timestamp() where id=c.id;
 return true;
end $$;

create function public.b2b_redeem_credit(p_kind text,p_target text default null,p_starts_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s public.platform_settings; e public.business_entitlements; b public.b2b_businesses;
 sku public.boost_products; w record; placement public.b2b_placements;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,674911));
 select * into strict s from public.platform_settings where id=1;
 if not s.billing_enabled or not s.paid_subscriptions_enabled or p_kind is null or p_kind not in ('weekly','monthly','daily_deal') then
   raise exception 'Included placements are unavailable';
 end if;
 select * into strict e from public.business_entitlements where owner_user_id=u for update;
 select * into strict b from public.b2b_businesses where owner_user_id=u;
 if e.status<>'active' or e.period_start>clock_timestamp() or e.period_end<=clock_timestamp() then raise exception 'An active paid plan is required'; end if;
 if not public.b2b_target_allowed(u,b.business_type,b.town,b.state,p_target) then raise exception 'Listing unavailable' using errcode='42501'; end if;
 if p_kind='weekly' and e.weekly_boost_credits<=0 then raise exception 'No Weekly Boost credits available'; end if;
 if p_kind='monthly' and e.monthly_boost_credits<=0 then raise exception 'No Monthly Boost credits available'; end if;
 if p_kind='daily_deal' and not e.free_daily_deals then raise exception 'Daily Deals are not included'; end if;
 select * into strict sku from public.boost_products where product_slug=case p_kind when 'weekly' then 'weekly_boost' when 'monthly' then 'monthly_boost' else 'daily_deal_7d' end;
 select * into strict w from public.b2b_slot_window(sku.product_slug,sku.duration_days,p_starts_at,'UTC');
 if w.starts_at>=e.period_end then raise exception 'Choose a start within this paid billing cycle'; end if;
 if exists(select 1 from public.b2b_placements p where p.owner_user_id=u and p.product_slug=sku.product_slug
   and p.target is not distinct from p_target and p.status='scheduled' and p.starts_at<w.ends_at and p.ends_at>w.starts_at)
   then raise exception 'An included placement is already scheduled for this listing and time'; end if;
 update public.business_entitlements set
    weekly_boost_credits=weekly_boost_credits-case when p_kind='weekly' then 1 else 0 end,
    monthly_boost_credits=monthly_boost_credits-case when p_kind='monthly' then 1 else 0 end,
    updated_at=clock_timestamp() where owner_user_id=u;
 insert into public.b2b_placements(owner_user_id,town,state,product_slug,target,source_checkout_id,entitlement_cycle_start,starts_at,ends_at)
 values(u,b.town,b.state,sku.product_slug,p_target,e.checkout_id,e.period_start,w.starts_at,w.ends_at) returning * into placement;
 return to_jsonb(placement);
end $$;

create function public.b2b_apply_event(p_checkout uuid,p_provider_id text,p_event_type text,p_event_id text,
 p_payment_id text,p_gross_cents integer,p_charged_at timestamptz,p_current_status text,
 p_status_at timestamptz,p_period_end timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.b2b_checkouts; previous public.b2b_provider_events; payment public.b2b_payments; settled boolean;
 is_settlement boolean; ent public.business_entitlements; plan public.subscription_plans; s public.platform_settings;
 provider_state text:=upper(coalesce(p_current_status,'')); shortened_end timestamptz; reversed timestamptz;
 commission integer; enforce_state boolean; effective_state text;
begin
 if coalesce(p_event_id,'') !~ '^[A-Za-z0-9_.:-]{8,150}$' then raise exception 'Invalid provider event ID'; end if;
 select * into strict c from public.b2b_checkouts where id=p_checkout and provider_id=p_provider_id;
 perform pg_advisory_xact_lock(hashtextextended(c.owner_user_id::text,674911));
 select * into strict c from public.b2b_checkouts where id=p_checkout and provider_id=p_provider_id for update;
 is_settlement:=p_event_type in ('PAYMENT.SALE.COMPLETED','PAYMENT.CAPTURE.COMPLETED');
 if c.kind='subscription' then
   if p_event_type not in ('PAYMENT.SALE.COMPLETED','BILLING.SUBSCRIPTION.ACTIVATED',
     'BILLING.SUBSCRIPTION.CANCELLED','BILLING.SUBSCRIPTION.SUSPENDED','BILLING.SUBSCRIPTION.EXPIRED','BILLING.SUBSCRIPTION.UPDATED') or p_event_type is null then
     raise exception 'Provider event is not a subscription event'; end if;
   if provider_state not in ('ACTIVE','CANCELLED','SUSPENDED','EXPIRED','APPROVAL_PENDING','APPROVED')
       or p_status_at is null or p_status_at< c.created_at-interval '5 minutes' or p_status_at>clock_timestamp()+interval '5 minutes'
     then raise exception 'Invalid PayPal subscription state'; end if;
   -- A verified sale can arrive ahead of PayPal's subscription status update.
   -- Do not mark that event processed; the webhook receiver must retry it.
   if is_settlement and provider_state in ('APPROVAL_PENDING','APPROVED') then
     raise exception 'PayPal subscription activation is still settling' using errcode='40001';
   end if;
 else
   if p_event_type is distinct from 'PAYMENT.CAPTURE.COMPLETED' or provider_state<>'COMPLETED'
        or c.capture_started_at is null then raise exception 'The capture is not authorized'; end if;
 end if;
 if is_settlement and (coalesce(p_payment_id,'') !~ '^[A-Za-z0-9-]{8,80}$'
    or p_gross_cents is distinct from c.price_cents or p_charged_at is null
    or p_charged_at<coalesce(c.capture_started_at,c.created_at)-interval '5 minutes'
    or p_charged_at>clock_timestamp()+interval '5 minutes') then raise exception 'Invalid captured amount or payment'; end if;
 if not is_settlement and p_payment_id is not null then raise exception 'Unexpected payment in a status event'; end if;

 insert into public.b2b_provider_events(event_id,event_type,checkout_id,payment_id)
 values(p_event_id,p_event_type,p_checkout,p_payment_id) on conflict do nothing;
 if not found then
   select * into strict previous from public.b2b_provider_events where event_id=p_event_id;
   if (previous.event_type,previous.checkout_id,previous.payment_id) is distinct from (p_event_type,p_checkout,p_payment_id)
     then raise exception 'Provider event is already used for another payment'; end if;
   return jsonb_build_object('id',c.id,'status',c.status,'duplicate',true);
 end if;

 if is_settlement then
   perform pg_advisory_xact_lock(hashtextextended(p_payment_id,674912));
   select reversed_at into reversed from public.b2b_reversed_payments where payment_id=p_payment_id;
   insert into public.b2b_payments(payment_id,checkout_id,owner_user_id,provider_id,gross_cents,charged_at,reversed_at)
     values(p_payment_id,c.id,c.owner_user_id,c.provider_id,p_gross_cents,p_charged_at,reversed)
     on conflict(payment_id) do nothing returning * into payment;
   settled:=found;
   if not settled then
     select * into strict payment from public.b2b_payments where payment_id=p_payment_id;
     if (payment.checkout_id,payment.provider_id,payment.gross_cents) is distinct from (c.id,c.provider_id,p_gross_cents) then
       raise exception 'Payment is already assigned to another checkout';
     end if;
     return jsonb_build_object('id',c.id,'status',c.status,'duplicate',true);
   end if;
   select * into strict s from public.platform_settings where id=1;
   commission:=floor(p_gross_cents::numeric*c.affiliate_commission_bps/10000);
   if s.referral_commissions_enabled and c.referrer_user_id is not null and commission>0 then
     insert into public.affiliate_ledger(referrer_user_id,referrer_profile_id,payment_id,source,gross_cents,commission_cents,
       charged_at,available_at,status,reversed_at)
     values(c.referrer_user_id,c.referrer_profile_id,payment.payment_id,c.kind,p_gross_cents,commission,
       p_charged_at,p_charged_at+interval '336 hours',case when reversed is null then 'earned' else 'reversed' end,reversed);
   end if;
 end if;

 if c.kind<>'subscription' then
   update public.b2b_checkouts set status=case when reversed is null then 'completed' else 'cancelled' end where id=c.id returning * into c;
   if reversed is null then
     insert into public.b2b_placements(owner_user_id,town,state,product_slug,target,source_payment_id,source_checkout_id,starts_at,ends_at)
     values(c.owner_user_id,c.town,c.state,c.product_slug,c.target,payment.payment_id,c.id,c.starts_at,c.ends_at);
   end if;
   return jsonb_build_object('id',c.id,'status',c.status);
 end if;

 enforce_state:=c.provider_status_at is null or p_status_at>c.provider_status_at
   or (p_status_at=c.provider_status_at and provider_state in ('CANCELLED','SUSPENDED','EXPIRED'));
 effective_state:=c.status;
 if enforce_state then
   effective_state:=case provider_state when 'CANCELLED' then 'cancelled' when 'EXPIRED' then 'expired'
      when 'SUSPENDED' then 'suspended' when 'ACTIVE' then 'active' else c.status end;
   if c.status in ('cancelled','expired') and effective_state='active' then effective_state:=c.status; end if;
   update public.b2b_checkouts set status=effective_state,provider_status_at=p_status_at where id=c.id;
 end if;
 select * into strict ent from public.business_entitlements where owner_user_id=c.owner_user_id for update;
 if effective_state in ('cancelled','suspended','expired') and ent.checkout_id=c.id then
    update public.business_entitlements set status=case when effective_state='suspended' then 'suspended' else 'cancelled' end,
      zero_platform_fee=false,weekly_boost_credits=0,monthly_boost_credits=0,category_pin_slots=0,free_daily_deals=false,
      updated_at=clock_timestamp() where owner_user_id=c.owner_user_id;
 elsif is_settlement and reversed is null and effective_state='active'
     and (ent.period_start is null or p_charged_at>ent.period_start)
     and (ent.checkout_id is distinct from c.id or ent.period_end is null or p_charged_at>=ent.period_end-interval '3 days') then
    -- Do not mint a second cycle from duplicate/early payments. The provider's next
    -- billing timestamp determines expiry, bounded to a real monthly billing cycle.
    shortened_end:=coalesce(p_period_end,p_charged_at+interval '1 month');
    if shortened_end<=p_charged_at or shortened_end>p_charged_at+interval '35 days'
       then shortened_end:=p_charged_at+interval '1 month'; end if;
    if shortened_end>clock_timestamp() then
      select * into strict plan from public.subscription_plans where plan_slug=c.product_slug and business_type=c.business_type;
      update public.business_entitlements set plan_slug=plan.plan_slug,status='active',zero_platform_fee=plan.zero_platform_fee,
       max_listings=plan.max_listings,max_towns=plan.max_towns,weekly_boost_credits=plan.weekly_boost_credits,
       monthly_boost_credits=plan.monthly_boost_credits,category_pin_slots=plan.category_pin_slots,
       free_daily_deals=plan.free_daily_deals,period_start=p_charged_at,period_end=shortened_end,checkout_id=c.id,
       last_payment_id=payment.payment_id,updated_at=clock_timestamp() where owner_user_id=c.owner_user_id;
    end if;
 end if;
 return jsonb_build_object('id',c.id,'status',effective_state);
end $$;

create function public.b2b_reverse_payment(p_payment_id text,p_event_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing public.b2b_provider_events; payment public.b2b_payments; reversed timestamptz;
begin
 if coalesce(p_payment_id,'') !~ '^[A-Za-z0-9-]{8,80}$' or coalesce(p_event_id,'') !~ '^[A-Za-z0-9_.:-]{8,150}$'
   then raise exception 'Invalid reversals identifiers'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_payment_id,674912));
 insert into public.b2b_provider_events(event_id,event_type,payment_id)
   values(p_event_id,'REVERSAL',p_payment_id) on conflict do nothing;
 if not found then
   select * into strict existing from public.b2b_provider_events where event_id=p_event_id;
   if (existing.event_type,existing.payment_id) is distinct from ('REVERSAL',p_payment_id)
     then raise exception 'Provider event is already assigned'; end if;
   return jsonb_build_object('payment_id',p_payment_id,'duplicate',true);
 end if;
 insert into public.b2b_reversed_payments(payment_id) values(p_payment_id)
   on conflict(payment_id) do nothing;
 select reversed_at into strict reversed from public.b2b_reversed_payments where payment_id=p_payment_id;
 update public.b2b_payments set reversed_at=reversed where payment_id=p_payment_id returning * into payment;
 if found then
   update public.affiliate_ledger set status='reversed',reversed_at=reversed where payment_id=p_payment_id;
   update public.b2b_placements set status='cancelled'
    where source_payment_id=p_payment_id or (source_checkout_id=payment.checkout_id and entitlement_cycle_start=payment.charged_at);
   update public.business_entitlements set status='suspended',zero_platform_fee=false,weekly_boost_credits=0,
      monthly_boost_credits=0,category_pin_slots=0,free_daily_deals=false,
      updated_at=clock_timestamp() where last_payment_id=p_payment_id;
 end if;
 return jsonb_build_object('payment_id',p_payment_id,'reversed',true);
end $$;

create function public.b2b_affiliate_earnings()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise exception 'Sign in first' using errcode='42501'; end if;
 select jsonb_build_object(
   'pending_cents',coalesce(sum(commission_cents) filter(where status='earned' and available_at>statement_timestamp()),0),
   'available_cents',coalesce(sum(commission_cents) filter(where status='earned' and available_at<=statement_timestamp()),0),
   'paid_cents',coalesce(sum(commission_cents) filter(where status='paid'),0)
 ) into result from public.affiliate_ledger where referrer_user_id=u;
 return result;
end $$;

revoke all on function public.b2b_join_free(text,text,text,text,text,text),
 public.b2b_target_allowed(uuid,text,text,text,text),public.b2b_public_checkout(public.b2b_checkouts),
 public.b2b_slot_window(text,integer,timestamptz,text),public.b2b_reserve_checkout(uuid,text,text,text,timestamptz,uuid,text),
 public.b2b_bind_checkout(uuid,uuid,text,text),public.b2b_authorize_capture(uuid,uuid),
 public.b2b_redeem_credit(text,text,timestamptz),public.b2b_apply_event(uuid,text,text,text,text,integer,timestamptz,text,timestamptz,timestamptz),
 public.b2b_reverse_payment(text,text),public.b2b_affiliate_earnings() from public,anon,authenticated,service_role;
grant execute on function public.b2b_reserve_checkout(uuid,text,text,text,timestamptz,uuid,text),
 public.b2b_bind_checkout(uuid,uuid,text,text),public.b2b_authorize_capture(uuid,uuid),
 public.b2b_apply_event(uuid,text,text,text,text,integer,timestamptz,text,timestamptz,timestamptz),
 public.b2b_reverse_payment(text,text),public.b2b_target_allowed(uuid,text,text,text,text) to service_role;
grant execute on function public.b2b_join_free(text,text,text,text,text,text),public.b2b_redeem_credit(text,text,timestamptz),
 public.b2b_affiliate_earnings() to authenticated;

commit;
