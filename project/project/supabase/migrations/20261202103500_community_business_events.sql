alter table public.business_events
  add column event_type text not null default 'business',
  add constraint business_events_event_type check (event_type in ('business', 'community'));

grant select (event_type) on public.business_events to anon;
