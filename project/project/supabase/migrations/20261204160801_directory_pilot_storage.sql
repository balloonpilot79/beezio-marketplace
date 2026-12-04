insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('directory-source', 'directory-source', false, 25000000, array['application/json']),
  ('directory-public', 'directory-public', true, 100000, array['application/json'])
on conflict (id) do nothing;

-- This app_metadata flag is assigned with the Auth admin API to the CI publisher.
-- Authenticated merchants cannot grant it to themselves through user metadata.
create policy "Directory publisher reads its snapshots"
on storage.objects for select to authenticated
using (
  bucket_id in ('directory-source', 'directory-public')
  and (select auth.jwt() -> 'app_metadata' ->> 'directory_publisher') = 'true'
);

create policy "Directory publisher creates snapshots"
on storage.objects for insert to authenticated
with check (
  bucket_id in ('directory-source', 'directory-public')
  and (select auth.jwt() -> 'app_metadata' ->> 'directory_publisher') = 'true'
);

create policy "Directory publisher updates only current manifests"
on storage.objects for update to authenticated
using (
  bucket_id = 'directory-public' and name ~ '^v1/[a-z0-9-]+/manifest[.]json$'
  and (select auth.jwt() -> 'app_metadata' ->> 'directory_publisher') = 'true'
)
with check (
  bucket_id = 'directory-public' and name ~ '^v1/[a-z0-9-]+/manifest[.]json$'
  and (select auth.jwt() -> 'app_metadata' ->> 'directory_publisher') = 'true'
);
