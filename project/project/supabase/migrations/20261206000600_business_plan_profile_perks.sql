begin;
create table public.b2b_business_profiles (
  owner_user_id uuid primary key references public.b2b_businesses(owner_user_id),
  address text not null default '' check (length(address)<=200),
  trade text not null default '' check (length(trade)<=60),
  website text not null default '', booking_url text not null default '',
  photos text[] not null default '{}' check (cardinality(photos)<=12),
  roster jsonb not null default '[]' check (jsonb_typeof(roster)='array' and jsonb_array_length(roster)<=100),
  extra_towns jsonb not null default '[]' check (jsonb_typeof(extra_towns)='array' and jsonb_array_length(extra_towns)<=4),
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.b2b_business_profiles enable row level security;
revoke all on public.b2b_business_profiles from public,anon,authenticated,service_role;
grant select on public.b2b_business_profiles to authenticated,service_role;
create policy b2b_read_own_public_fields on public.b2b_business_profiles for select to authenticated
  using (owner_user_id=(select auth.uid()));

alter table public.b2b_checkouts add column pin_scope text;
create index b2b_checkout_pin_capacity on public.b2b_checkouts(pin_scope,status) where pin_scope is not null;

create function public.b2b_profile_https(input text) returns boolean language sql immutable set search_path='' as $$
  select input is not null and length(input) between 9 and 2048 and strpos(input,chr(92))=0 and
    input ~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z][A-Za-z0-9-]*([/?#][^[:space:]]*)?$'
$$;
create function public.b2b_trade_key(input text) returns text language sql immutable set search_path='' as $$
  select trim(regexp_replace(lower(coalesce(input,'')),'[^a-z0-9]+',' ','g'));
$$;

create function public.b2b_update_profile(p_address text,p_trade text,p_website text,p_booking_url text,
 p_photos text[],p_roster jsonb,p_towns jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare owner uuid:=auth.uid(); b public.b2b_businesses; e public.business_entitlements;
 old public.b2b_business_profiles; detail jsonb; seen text[]:='{}'; cleaned jsonb:='[]'; town_key text;
 can_gallery boolean; can_roster boolean; can_towns boolean;
begin
 if owner is null then raise exception 'Sign in first' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text,674911));
 select * into strict b from public.b2b_businesses where owner_user_id=owner;
 select * into old from public.b2b_business_profiles where owner_user_id=owner;
 select * into e from public.business_entitlements where owner_user_id=owner and status='active' and period_end>clock_timestamp() for share;
 can_gallery:=coalesce(e.plan_slug in ('verified_pro','category_sponsor'),false);
 can_roster:=coalesce(e.plan_slug='re_brokerage',false);
 can_towns:=coalesce(e.plan_slug='enterprise_retailer',false);
 p_address:=coalesce(trim(p_address),old.address,'');
 p_trade:=coalesce(trim(p_trade),old.trade,'');
 if length(p_address)>200 or length(p_trade)>60 or p_trade ~ '[[:cntrl:]]' or p_address ~ '[[:cntrl:]]'
   then raise exception 'Invalid public address or trade category' using errcode='22023'; end if;
 if public.b2b_trade_key(p_trade)<>public.b2b_trade_key(old.trade) and exists (
   select 1 from public.b2b_checkouts c where c.owner_user_id=owner and c.product_slug='category_sponsor'
     and (c.status in ('bound','active','suspended') or (c.status='reserved' and c.expires_at>clock_timestamp())))
   then raise exception 'A locked town and trade cannot change during a sponsorship' using errcode='42501'; end if;
 if not can_gallery and (p_website is not null or p_booking_url is not null or p_photos is not null)
   then raise exception 'Website, booking and gallery require an active service plan' using errcode='42501'; end if;
 if (coalesce(trim(p_website),'')<>'' and not public.b2b_profile_https(trim(p_website)))
   or (coalesce(trim(p_booking_url),'')<>'' and not public.b2b_profile_https(trim(p_booking_url)))
   or cardinality(p_photos)>12 or exists(select 1 from unnest(p_photos) u(url) where not public.b2b_profile_https(u.url))
   then raise exception 'Enter valid public HTTPS links' using errcode='22023'; end if;
 if p_roster is not null then
   if not can_roster then raise exception 'Agent roster requires an active Brokerage plan' using errcode='42501'; end if;
   if jsonb_typeof(p_roster)<>'array' or jsonb_array_length(p_roster)>100 or octet_length(p_roster::text)>60000
     then raise exception 'Invalid agent roster' using errcode='22023'; end if;
   for detail in select value from jsonb_array_elements(p_roster) loop
     if jsonb_typeof(detail)<>'object' or coalesce(length(trim(detail->>'name')),0) not between 2 and 120
       or coalesce(detail->>'phone','') !~ '^(\+?[0-9]{10,15})?$'
       or (coalesce(detail->>'website','')<>'' and not public.b2b_profile_https(detail->>'website')) then
       raise exception 'Enter a public roster name and valid optional phone or website' using errcode='22023';
     end if;
     cleaned:=cleaned||jsonb_build_array(jsonb_build_object('name',trim(detail->>'name'),
       'phone',coalesce(detail->>'phone',''),'website',coalesce(detail->>'website','')));
   end loop;
   p_roster:=cleaned;
 end if;
 if p_towns is not null then
   if not can_towns then raise exception 'Additional towns require an active Enterprise Retailer plan' using errcode='42501'; end if;
   if jsonb_typeof(p_towns)<>'array' or jsonb_array_length(p_towns)>least(e.max_towns-1,4) or octet_length(p_towns::text)>1200
     then raise exception 'Choose at most four additional towns' using errcode='22023'; end if;
   cleaned:='[]'; seen:=array[lower(b.town)||','||b.state];
   for detail in select value from jsonb_array_elements(p_towns) loop
     if jsonb_typeof(detail)<>'object' or coalesce(length(trim(detail->>'city')),0) not between 1 and 80
       or coalesce(detail->>'city','') ~ '([[:cntrl:]]|[%_])'
       or coalesce(detail->>'state','') !~ '^(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)$' then
       raise exception 'Enter a town and valid state code' using errcode='22023';
     end if;
     town_key:=lower(trim(detail->>'city'))||','||(detail->>'state');
     if town_key=any(seen) then raise exception 'Town is already included' using errcode='22023'; end if;
     seen:=array_append(seen,town_key);
     cleaned:=cleaned||jsonb_build_array(jsonb_build_object('city',trim(detail->>'city'),'state',detail->>'state'));
   end loop;
   p_towns:=cleaned;
 end if;
 insert into public.b2b_business_profiles(owner_user_id,address,trade,website,booking_url,photos,roster,extra_towns)
 values(owner,p_address,p_trade,coalesce(trim(p_website),old.website,''),coalesce(trim(p_booking_url),old.booking_url,''),
   coalesce(p_photos,old.photos,'{}'),coalesce(p_roster,old.roster,'[]'),coalesce(p_towns,old.extra_towns,'[]'))
 on conflict(owner_user_id) do update set address=excluded.address,trade=excluded.trade,website=excluded.website,
   booking_url=excluded.booking_url,photos=excluded.photos,roster=excluded.roster,extra_towns=excluded.extra_towns,
   updated_at=clock_timestamp();
end $$;

create function public.b2b_guard_pin_capacity() returns trigger language plpgsql security definer set search_path='' as $$
declare trade_key text; cap integer;
begin
 if tg_op='UPDATE' then
   if new.pin_scope is distinct from old.pin_scope then raise exception 'The reserved sponsorship scope cannot change'; end if;
   return new;
 end if;
 if new.kind<>'subscription' or new.product_slug not in ('category_sponsor','auto_franchise') then
   new.pin_scope:=null;
   return new;
 end if;
 if new.product_slug='category_sponsor' then
   select public.b2b_trade_key(p.trade) into trade_key from public.b2b_business_profiles p where p.owner_user_id=new.owner_user_id;
   if coalesce(trade_key,'')='' then raise exception 'Choose your trade category before reserving a sponsorship' using errcode='22023'; end if;
   cap:=3;
 else
   trade_key:='automotive'; cap:=1;
 end if;
 new.pin_scope:=new.product_slug || ':' || new.state || ':' || public.b2b_trade_key(new.town) || ':' || trade_key;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.pin_scope,200610));
 if (select count(*) from public.b2b_checkouts c where c.pin_scope=new.pin_scope and
     (c.status in ('bound','active','suspended') or (c.status='reserved' and c.expires_at>clock_timestamp()))) >= cap then
   raise exception 'No pinned sponsorships are available in this town and category' using errcode='23514';
 end if;
 return new;
end $$;
create trigger b2b_lock_pin_capacity before insert or update on public.b2b_checkouts
  for each row execute function public.b2b_guard_pin_capacity();

create function public.b2b_public_additional_town_retailers(p_town text,p_state text)
returns table(owner_user_id uuid,business_type text,business_name text,town text,state text,phone text)
language sql stable security definer set search_path='' as $$
 select b.owner_user_id,b.business_type,b.business_name,p_town,p_state,b.phone
 from public.b2b_businesses b
 join public.b2b_business_profiles p on p.owner_user_id=b.owner_user_id
 join public.business_entitlements e on e.owner_user_id=b.owner_user_id
 where e.plan_slug='enterprise_retailer' and e.status='active' and e.period_end>statement_timestamp()
   and exists(select 1 from jsonb_array_elements(p.extra_towns) x
      where lower(x->>'city')=lower(trim(p_town)) and x->>'state'=p_state)
 order by b.business_name limit 50
$$;
revoke all on function public.b2b_profile_https(text),public.b2b_trade_key(text),public.b2b_guard_pin_capacity(),
 public.b2b_update_profile(text,text,text,text,text[],jsonb,jsonb),public.b2b_public_additional_town_retailers(text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.b2b_update_profile(text,text,text,text,text[],jsonb,jsonb) to authenticated;
grant execute on function public.b2b_public_additional_town_retailers(text,text) to service_role;
commit;
