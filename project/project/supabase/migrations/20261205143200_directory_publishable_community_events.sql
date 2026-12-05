-- A legacy published event stays public exactly as before, but only reviewed
-- community submissions can be copied into automatically generated town guides.
begin;

create table public.town_event_approvals (
  event_id uuid primary key references public.business_events(id) on delete cascade,
  decision text not null check (decision in ('approved', 'revoked')),
  review_token text not null check (review_token ~ '^[a-f0-9]{64}$'),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz not null default now()
);
alter table public.town_event_approvals enable row level security;
revoke all on public.town_event_approvals from public, anon, authenticated;

create function public.directory_community_event_fingerprint(event_row public.business_events)
returns text
language sql stable set search_path = '' as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(
    event_row.id, event_row.owner_user_id, event_row.title, event_row.description, event_row.venue,
    event_row.city, event_row.state, event_row.zip, extract(epoch from event_row.starts_at),
    extract(epoch from event_row.ends_at), event_row.image_url, event_row.event_url, event_row.status,
    event_row.event_type, event_row.event_category, event_row.classified_listing_id
  )::text, 'UTF8')), 'hex')
$$;
revoke all on function public.directory_community_event_fingerprint(public.business_events)
  from public, anon, authenticated;

create function public.directory_invalidate_community_event_review()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.directory_community_event_fingerprint(old) <> public.directory_community_event_fingerprint(new) then
    delete from public.town_event_approvals a where a.event_id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.directory_invalidate_community_event_review() from public, anon, authenticated;
create trigger directory_invalidate_community_event_review
  after update on public.business_events
  for each row execute function public.directory_invalidate_community_event_review();

create function public.directory_list_community_event_reviews(
  approval_filter text default 'pending', max_rows integer default 50,
  town_city text default null, town_state text default null
)
returns table(id uuid, title text, description text, venue text, city text, state text, starts_at timestamptz,
  ends_at timestamptz, image_url text, event_url text, review_status text, review_token text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.classified_is_role(array['admin']) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if approval_filter is null or approval_filter not in ('pending', 'approved', 'revoked', 'all')
      or max_rows is null or max_rows not between 1 and 100
      or (town_city is null) <> (town_state is null)
      or (town_city is not null and (length(btrim(town_city)) not between 1 and 100
          or upper(btrim(town_state)) !~ '^[A-Z]{2}$')) then
    raise exception 'Invalid review filter or row limit' using errcode = '22023';
  end if;
  return query
    select e.id, e.title, e.description, e.venue, e.city, e.state, e.starts_at, e.ends_at, e.image_url, e.event_url,
      coalesce(a.decision, 'pending'), token.value
    from public.business_events e
    cross join lateral (select public.directory_community_event_fingerprint(e) as value) token
    left join public.town_event_approvals a on a.event_id = e.id and a.review_token = token.value
    where e.status = 'published' and e.event_type = 'community' and e.classified_listing_id is null
      and e.starts_at >= now() and e.ends_at > now()
      and (town_city is null or (lower(btrim(e.city)) = lower(btrim(town_city))
        and upper(btrim(e.state)) = upper(btrim(town_state))))
      and (approval_filter = 'all' or approval_filter = coalesce(a.decision, 'pending'))
    order by e.starts_at, e.id limit max_rows;
end $$;

create function public.directory_set_community_event_approval(event_id uuid, approved boolean, review_token text)
returns void
language plpgsql security definer set search_path = '' as $$
declare current_token text;
begin
  if not public.classified_is_role(array['admin']) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if event_id is null or approved is null or review_token is null or review_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid approval request' using errcode = '22023';
  end if;
  select public.directory_community_event_fingerprint(e) into current_token
    from public.business_events e
    where e.id = directory_set_community_event_approval.event_id and e.status = 'published'
      and e.event_type = 'community' and e.classified_listing_id is null
      and e.starts_at >= now() and e.ends_at > now()
    for update;
  if current_token is distinct from review_token then
    raise exception 'Event changed or is no longer reviewable; refresh before deciding' using errcode = '40001';
  end if;
  insert into public.town_event_approvals as a (event_id, decision, review_token, decided_by, decided_at)
    values (directory_set_community_event_approval.event_id, case when approved then 'approved' else 'revoked' end,
      current_token, auth.uid(), now())
    on conflict on constraint town_event_approvals_pkey do update set decision = excluded.decision,
      review_token = excluded.review_token, decided_by = excluded.decided_by, decided_at = excluded.decided_at;
end $$;

revoke all on function public.directory_list_community_event_reviews(text,integer,text,text),
  public.directory_set_community_event_approval(uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.directory_list_community_event_reviews(text,integer,text,text),
  public.directory_set_community_event_approval(uuid,boolean,text) to authenticated;

-- CI may snapshot only already-public community events for one municipality.
-- This does not grant table access or modify existing author or public policies.
create function public.directory_publishable_community_events(
  town_city text, town_state text, window_start timestamptz, window_end timestamptz
)
returns table(id uuid, title text, venue text, starts_at timestamptz, zip text, image_url text, event_url text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'directory_publisher', '') <> 'true' then
    raise exception 'Directory publisher access required' using errcode = '42501';
  end if;
  if town_city is null or length(btrim(town_city)) not between 1 and 100
      or town_state is null or upper(btrim(town_state)) !~ '^[A-Z]{2}$'
      or window_start is null or window_end is null or window_end <= window_start
      or window_end > window_start + interval '1440 hours' then
    raise exception 'Invalid town or date range' using errcode = '22023';
  end if;
  return query select e.id, e.title, e.venue, e.starts_at, e.zip, e.image_url, e.event_url
    from public.business_events e
    join public.town_event_approvals a on a.event_id = e.id and a.decision = 'approved'
      and a.review_token = public.directory_community_event_fingerprint(e)
    where e.status = 'published' and e.event_type = 'community' and e.classified_listing_id is null
      and lower(btrim(e.city)) = lower(btrim(town_city))
      and upper(btrim(e.state)) = upper(btrim(town_state))
      and e.starts_at >= greatest(window_start, now()) and e.starts_at <= window_end
      and e.ends_at > now()
    order by e.starts_at, e.id limit 50;
end $$;

revoke all on function public.directory_publishable_community_events(text,text,timestamptz,timestamptz)
  from public, anon, authenticated;
grant execute on function public.directory_publishable_community_events(text,text,timestamptz,timestamptz)
  to authenticated;

commit;
