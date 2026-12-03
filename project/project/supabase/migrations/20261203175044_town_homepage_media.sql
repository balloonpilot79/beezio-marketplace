create table public.town_homepage_media (
  city text not null check (char_length(trim(city)) between 1 and 80),
  city_key text generated always as (lower(regexp_replace(trim(city), '[[:space:]]+', ' ', 'g'))) stored,
  state text not null check (state ~ '^[A-Z]{2}$'),
  photo_url text check (char_length(photo_url) <= 2048 and photo_url ~ '^https://[^[:space:]]+$'),
  photo_alt text not null default '' check (char_length(photo_alt) <= 160),
  featured_business_owner_id uuid,
  primary key (state, city_key),
  check (photo_url is not null or featured_business_owner_id is not null)
);

alter table public.town_homepage_media enable row level security;
revoke all on public.town_homepage_media from anon, authenticated;
grant select on public.town_homepage_media to anon, authenticated;
grant insert, update, delete on public.town_homepage_media to authenticated;
create policy town_homepage_public_read on public.town_homepage_media for select to anon, authenticated using (true);
create policy town_homepage_admin_insert on public.town_homepage_media for insert to authenticated
  with check ((select public.classified_is_role(array['admin'])));
create policy town_homepage_admin_update on public.town_homepage_media for update to authenticated
  using ((select public.classified_is_role(array['admin'])))
  with check ((select public.classified_is_role(array['admin'])));
create policy town_homepage_admin_delete on public.town_homepage_media for delete to authenticated
  using ((select public.classified_is_role(array['admin'])));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('town-homepage-media', 'town-homepage-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

create policy town_homepage_admin_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'town-homepage-media'
  and (select public.classified_is_role(array['admin']))
);
