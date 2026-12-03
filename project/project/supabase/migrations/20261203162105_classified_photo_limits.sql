alter table public.classified_listings
  drop constraint classified_listings_photos_check,
  add constraint classified_listings_photos_check check (
    cardinality(photos) between 1 and case when kind = 'property' then 24 else 12 end
    and array_position(photos, null) is null
    and array_to_string(photos, chr(10)) ~ '^https://[^[:space:]]+(\nhttps://[^[:space:]]+)*$'
    and char_length(array_to_string(photos, '')) <= 18000
  );

create function public.enforce_classified_vehicle_photo_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.kind = 'vehicle' and cardinality(new.photos) > 8 then
    -- Keep existing galleries intact when a dealer edits unrelated listing details.
    if tg_op = 'UPDATE' then
      if old.kind = new.kind and old.photos = new.photos then
        return new;
      end if;
    end if;
    raise exception 'Vehicle listings can have up to 8 photos.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger enforce_classified_vehicle_photo_limit
  before insert or update of kind, photos on public.classified_listings
  for each row execute function public.enforce_classified_vehicle_photo_limit();

revoke execute on function public.enforce_classified_vehicle_photo_limit() from public, anon, authenticated;
