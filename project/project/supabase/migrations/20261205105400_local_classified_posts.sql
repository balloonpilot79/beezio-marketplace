-- Community notices are separate from licensed property, vehicle and paid service listings.
begin;

create table public.local_classified_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  city text not null check (char_length(city) between 1 and 100 and city = btrim(city)),
  city_key text generated always as (lower(city)) stored,
  state text not null check (state in ('AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY')),
  category text not null check (category in ('help_wanted', 'for_rent', 'housing_wanted')),
  title text not null check (char_length(title) between 5 and 120),
  description text not null check (char_length(description) between 10 and 2500),
  contact_url text not null default '' check (contact_url = '' or
    (char_length(contact_url) <= 500 and contact_url ~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z][A-Za-z0-9-]*([/?#][^[:space:]]*)?$')),
  status text not null default 'review' check (status in ('review', 'approved', 'rejected', 'closed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  check ((status = 'approved') = (expires_at is not null))
);
create index local_classified_town_feed on public.local_classified_posts
  (state, city_key, created_at desc, id) where status = 'approved';
create index local_classified_author on public.local_classified_posts (author_id, created_at desc);
create index local_classified_author_town on public.local_classified_posts (author_id, state, city_key, created_at desc);
create index local_classified_review on public.local_classified_posts (created_at) where status = 'review';

create table public.local_classified_reports (
  post_id uuid not null references public.local_classified_posts(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 5 and 500),
  created_at timestamptz not null default now(),
  resolved boolean not null default false,
  primary key (post_id, reporter_id)
);
create index local_classified_unresolved_report on public.local_classified_reports (created_at) where not resolved;

alter table public.local_classified_posts enable row level security;
alter table public.local_classified_reports enable row level security;
revoke all on public.local_classified_posts, public.local_classified_reports from public, anon, authenticated;
grant select on public.local_classified_posts, public.local_classified_reports to authenticated;
grant update(resolved) on public.local_classified_reports to authenticated;
create policy local_classified_owner_or_admin on public.local_classified_posts for select to authenticated
  using (author_id = (select auth.uid()) or (select public.classified_is_role(array['admin'])));
create policy local_classified_reports_admin_read on public.local_classified_reports for select to authenticated
  using ((select public.classified_is_role(array['admin'])));
create policy local_classified_reports_admin_resolve on public.local_classified_reports for update to authenticated
  using ((select public.classified_is_role(array['admin']))) with check ((select public.classified_is_role(array['admin'])));

-- Only the public fields below are projected; author identity and account contact stay private.
create function public.local_classified_feed(town_city text, town_state text, post_category text default null, page_offset integer default 0)
returns table (id uuid, category text, title text, description text, contact_url text, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.category, p.title, p.description, p.contact_url, p.created_at, p.expires_at
  from public.local_classified_posts p
  where p.status = 'approved' and p.expires_at > now()
    and p.city_key = lower(btrim(town_city)) and p.state = upper(btrim(town_state))
    and (post_category is null or p.category = post_category)
  order by p.created_at desc, p.id limit 25 offset greatest(0, least(page_offset, 25000))
$$;

create function public.local_classified_submit(town_city text, town_state text, post_category text,
  post_title text, post_description text, public_contact_url text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); new_id uuid;
begin
  if uid is null or not exists (select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'Verify your account email before posting.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('local-classified:' || uid::text, 0));
  if (select count(*) from public.local_classified_posts where author_id = uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'You can submit up to five posts per day.' using errcode = 'P0001';
  end if;
  insert into public.local_classified_posts (author_id, city, state, category, title, description, contact_url)
  values (uid, btrim(town_city), upper(btrim(town_state)), post_category, btrim(post_title),
    btrim(post_description), btrim(coalesce(public_contact_url, '')))
  returning id into new_id;
  return new_id;
end $$;

create function public.local_classified_close(post_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.local_classified_posts set status = 'closed', expires_at = null
    where id = post_id and author_id = auth.uid() and status <> 'closed';
  if not found then raise exception 'You cannot close this post.' using errcode = '42501'; end if;
end $$;

create function public.local_classified_report(post_id uuid, report_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists (select 1 from auth.users where id = uid and email_confirmed_at is not null) then
    raise exception 'Verify your account email before reporting.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.local_classified_posts p where p.id = post_id
      and p.status = 'approved' and p.expires_at > now() and p.author_id <> uid) then
    raise exception 'This post cannot be reported.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('local-classified-report:' || uid::text, 0));
  if (select count(*) from public.local_classified_reports where reporter_id = uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'You can report up to ten posts per day.' using errcode = 'P0001';
  end if;
  insert into public.local_classified_reports (post_id, reporter_id, reason) values (post_id, uid, btrim(report_reason))
  on conflict do nothing;
end $$;

create function public.local_classified_moderate(post_id uuid, decision text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.classified_is_role(array['admin']) then
    raise exception 'Not authorized to moderate classifieds.' using errcode = '42501';
  end if;
  if decision is null or decision not in ('approved', 'rejected') then
    raise exception 'Unknown decision.' using errcode = '22023';
  end if;
  update public.local_classified_posts set status = decision,
    expires_at = case when decision = 'approved' then now() + interval '30 days' end
  where id = post_id and status <> 'closed';
  if not found then raise exception 'This post is closed or missing.' using errcode = '22023'; end if;
  if decision = 'rejected' then
    update public.local_classified_reports r set resolved = true where r.post_id = local_classified_moderate.post_id;
  end if;
end $$;

revoke all on function public.local_classified_feed(text,text,text,integer),
  public.local_classified_submit(text,text,text,text,text,text), public.local_classified_close(uuid),
  public.local_classified_report(uuid,text), public.local_classified_moderate(uuid,text)
  from public, anon, authenticated;
grant execute on function public.local_classified_feed(text,text,text,integer) to anon, authenticated;
grant execute on function public.local_classified_submit(text,text,text,text,text,text),
  public.local_classified_close(uuid), public.local_classified_report(uuid,text),
  public.local_classified_moderate(uuid,text) to authenticated;
commit;
