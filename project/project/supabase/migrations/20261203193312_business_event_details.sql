alter table public.business_events
  add column event_category text check (event_category in ('concert','festival','fair','show','other')),
  add column event_url text check (char_length(event_url) <= 2048 and event_url ~ '^https://[^[:space:]]+$');

grant select (event_category, event_url) on public.business_events to anon, authenticated;
