-- CI reads only public identifiers necessary to keep approved claims out of static claim CTAs.
-- Existing claim records and their policies remain unchanged.
create function public.directory_publisher_claimed_stores(town_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare result jsonb;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'directory_publisher', '') <> 'true' then
    raise exception 'Directory publisher access required' using errcode = '42501';
  end if;
  if town_slug is null or length(town_slug) > 100
     or town_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*-[a-z]{2}$' then
    raise exception 'Invalid directory town' using errcode = '22023';
  end if;
  select coalesce(jsonb_object_agg(b.source_id, case when s.subdomain ~ '^[a-zA-Z0-9-]{1,63}$'
      then '/store/' || s.subdomain else '' end), '{}'::jsonb)
    into result
    from public.directory_crm_businesses b
    left join public.store_settings s on s.id = b.store_id
    where b.market = town_slug and b.owner_profile_id is not null;
  return result;
end $$;
revoke all on function public.directory_publisher_claimed_stores(text) from public, anon, authenticated;
grant execute on function public.directory_publisher_claimed_stores(text) to authenticated;
