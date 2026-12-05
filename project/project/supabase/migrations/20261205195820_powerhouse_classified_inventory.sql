-- Owner-supplied, moderated inventory for verified listings businesses with paid
-- Directory Powerhouse access. No remote feed fetching or generated inventory.
begin;

create table public.classified_inventory_imports (
  owner_id uuid not null,
  kind text not null,
  inventory_id text not null check (inventory_id ~ '^[a-z0-9][a-z0-9_.:/-]{0,79}$'),
  listing_id uuid not null unique references public.classified_listings(id) on delete cascade,
  submitted_fields jsonb not null check (jsonb_typeof(submitted_fields) = 'object'),
  created_at timestamptz not null default now(),
  primary key (owner_id, kind, inventory_id),
  foreign key (owner_id, kind) references public.classified_verifications(owner_id, kind) on delete cascade
);
create index classified_inventory_imports_daily on public.classified_inventory_imports(owner_id, created_at);
alter table public.classified_inventory_imports enable row level security;
revoke all on public.classified_inventory_imports from public, anon, authenticated;

create function public.classified_inventory_available(listing_kind text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() is not null
    and listing_kind in ('property','vehicle')
    and public.classified_is_role(array['seller','admin'])
    and public.has_directory_powerhouse(auth.uid())
    and exists (select 1 from public.classified_verifications as v
      where v.owner_id = auth.uid() and v.kind = listing_kind and v.status = 'verified'), false)
$$;

create function public.classified_import_inventory(listing_kind text, inventory_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  row_data jsonb;
  row_fields jsonb;
  row_key text;
  keys text[] := '{}';
  row_number integer;
  prior public.classified_inventory_imports;
  saved uuid;
  added integer := 0;
  revised integer := 0;
  unchanged integer := 0;
  daily_adds integer;
begin
  if not public.classified_inventory_available(listing_kind) then
    raise exception 'Bulk import requires active Directory Powerhouse and verification for this listing type.' using errcode = '42501';
  end if;

  if jsonb_typeof(inventory_rows) is distinct from 'array' or octet_length(inventory_rows::text) > 250000 then
    raise exception 'Upload one JSON array of inventory, up to 250 KB.' using errcode = '22023';
  end if;
  if jsonb_array_length(inventory_rows) not between 1 and 25 then
    raise exception 'Upload between 1 and 25 records at a time.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(owner::text, 7391));
  -- Check entitlement again after any wait for another upload from the same owner.
  if not public.classified_inventory_available(listing_kind) then
    raise exception 'Bulk import requires active Directory Powerhouse and verification for this listing type.' using errcode = '42501';
  end if;
  select count(*) into daily_adds from public.classified_inventory_imports i
    where i.owner_id = owner and i.created_at > now() - interval '24 hours';

  for row_data, row_number in
    select value, n::integer from jsonb_array_elements(inventory_rows) with ordinality as batch(value,n)
  loop
    begin
      if jsonb_typeof(row_data) <> 'object' then raise exception 'Expected an inventory record.'; end if;
      if exists (
        select 1 from jsonb_object_keys(row_data) as source(field)
        where field not in ('inventory_id','category','title','description','price_cents','city','state','zip',
          'county','address','photos','details','agent_name','contact_email','contact_phone','external_url','test_drive_url','availability')
      ) then
        raise exception 'The inventory record has unsupported fields. Use the provided template.';
      end if;
      row_key := lower(btrim(row_data->>'inventory_id'));
      if jsonb_typeof(row_data->'inventory_id') is distinct from 'string' or row_key !~ '^[a-z0-9][a-z0-9_.:/-]{0,79}$' then
        raise exception 'Enter a stable inventory ID (1–80 characters: letters, numbers, dot, colon, dash, slash, or underscore).';
      end if;
      if row_key = any(keys) then raise exception 'The same inventory ID appears more than once.'; end if;
      keys := array_append(keys, row_key);

      if exists (
        select 1 from jsonb_each(row_data) as value(field, field_value)
          where field not in ('price_cents','photos','details') and jsonb_typeof(field_value) <> 'string'
      ) or jsonb_typeof(row_data->'price_cents') is distinct from 'number'
        or coalesce(row_data->>'price_cents','') !~ '^[0-9]{1,10}$' then
        raise exception 'Use text for listing fields other than price_cents, photos and details; use whole cents for price_cents.';
      end if;
      if jsonb_typeof(row_data->'photos') is distinct from 'array' or
        (row_data ? 'details' and jsonb_typeof(row_data->'details') <> 'object') then
        raise exception 'Provide a photos array and, if used, a details object.';
      end if;
      if exists (
        select 1 from (
          select photo as link from jsonb_array_elements_text(row_data->'photos') as gallery(photo)
          union all select row_data->>'external_url' where coalesce(row_data->>'external_url','') <> ''
          union all select row_data->>'test_drive_url' where coalesce(row_data->>'test_drive_url','') <> ''
        ) as links
        where link is null or link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z][A-Za-z0-9-]*([/?#][^[:space:]]*)?$'
          or strpos(link, chr(92)) > 0
      ) or exists (select 1 from jsonb_array_elements(row_data->'photos') as gallery(photo) where jsonb_typeof(photo) <> 'string')
      then raise exception 'Photos and external links must use public HTTPS URLs without credentials.'; end if;

      row_fields := (row_data - 'inventory_id') || jsonb_build_object(
        'kind', listing_kind, 'reach', 'local', 'targets', '[]'::jsonb,
        'availability', coalesce(row_data->>'availability', 'available')
      );
      select * into prior from public.classified_inventory_imports i
        where i.owner_id = owner and i.kind = listing_kind and i.inventory_id = row_key;
      if found then
        if prior.submitted_fields = row_fields then
          unchanged := unchanged + 1;
        else
          perform public.classified_save(prior.listing_id, row_fields);
          update public.classified_inventory_imports i set submitted_fields = row_fields
            where i.owner_id = owner and i.kind = listing_kind and i.inventory_id = row_key;
          revised := revised + 1;
        end if;
      else
        if daily_adds + added >= 250 then
          raise exception 'Daily limit of 250 newly imported listings reached.';
        end if;
        saved := public.classified_save(null, row_fields);
        insert into public.classified_inventory_imports(owner_id, kind, inventory_id, listing_id, submitted_fields)
        values (owner, listing_kind, row_key, saved, row_fields);
        added := added + 1;
      end if;
    exception when others then
      raise exception 'Row %: %. Nothing was imported.', row_number, rtrim(sqlerrm, '.') using errcode = '22023';
    end;
  end loop;
  return jsonb_build_object('added', added, 'revised', revised, 'unchanged', unchanged);
end;
$$;

revoke all on function public.classified_inventory_available(text), public.classified_import_inventory(text,jsonb)
  from public, anon, authenticated;
grant execute on function public.classified_inventory_available(text), public.classified_import_inventory(text,jsonb)
  to authenticated;
commit;
