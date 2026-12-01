-- Staff can clean up inactive storefront records under their own admin identity.
create function public.admin_storefront_cleanup(
  p_store uuid default null, p_search text default '', p_kind text default null,
  p_item uuid default null, p_reason text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  owner_id uuid;
  business_name text;
  deleted_id uuid;
  reason text := trim(coalesce(p_reason, ''));
begin
  if not public.can_moderate_marketplace_reports() then
    raise exception 'An active admin account is required.' using errcode = '42501';
  end if;

  if p_store is null then
    if p_item is not null or p_kind is not null then
      raise exception 'Choose the storefront first.' using errcode = '22023';
    end if;
    return jsonb_build_object('stores', coalesce((
      select jsonb_agg(to_jsonb(matches) order by matches.store_name) from (
        select store.id, store.store_name, store.subdomain
        from public.store_settings store join public.profiles owner on owner.id = store.seller_id
        where owner.user_id is not null and char_length(trim(coalesce(p_search, ''))) between 2 and 100
          and (strpos(lower(coalesce(store.store_name,'')), lower(trim(p_search))) > 0
            or strpos(lower(coalesce(store.subdomain,'')), lower(trim(p_search))) > 0)
        order by store.store_name, store.id limit 20
      ) matches
    ), '[]'::jsonb));
  end if;

  select owner.user_id, store.store_name into owner_id, business_name
  from public.store_settings store join public.profiles owner on owner.id = store.seller_id
  where store.id = p_store and owner.user_id is not null for share of store, owner;
  if not found then raise exception 'Storefront unavailable.' using errcode = '22023'; end if;

  if p_item is not null or p_kind is not null then
    if p_item is null or p_kind is null or char_length(reason) not between 5 and 500 then
      raise exception 'Choose one record and enter a reason between 5 and 500 characters.' using errcode = '22023';
    end if;
    case p_kind
      when 'menu' then
        delete from public.business_menu_items where id = p_item and owner_user_id = owner_id and not published returning id into deleted_id;
      when 'event' then
        delete from public.business_events where id = p_item and owner_user_id = owner_id and status in ('draft', 'cancelled') returning id into deleted_id;
      when 'promotion' then
        delete from public.business_promotions where id = p_item and owner_user_id = owner_id and cancelled
          and ad_checkout_id is null returning id into deleted_id;
      else
        raise exception 'Choose an eligible storefront record.' using errcode = '22023';
    end case;
    if deleted_id is null then
      raise exception 'This record is no longer eligible for removal.' using errcode = '22023';
    end if;
    insert into public.audit_log (actor_user_id, action, entity_type, entity_id, details)
    values (actor, 'ADMIN_STOREFRONT_CLEANUP', p_kind, deleted_id, jsonb_build_object('store_id', p_store, 'reason', reason));
    return jsonb_build_object('removed', deleted_id);
  end if;

  return jsonb_build_object(
    'name', business_name,
    'published_menu_count', (select count(*) from public.business_menu_items where owner_user_id = owner_id and published),
    'items', coalesce((
      select jsonb_agg(to_jsonb(eligible) order by eligible.kind, eligible.title, eligible.id) from (
        select 'menu'::text as kind, id, name as title, 'draft'::text as status
        from public.business_menu_items where owner_user_id = owner_id and not published
        union all
        select 'event', id, title, status
        from public.business_events where owner_user_id = owner_id and status in ('draft', 'cancelled')
        union all
        select 'promotion', id, title, 'cancelled'
        from public.business_promotions where owner_user_id = owner_id and cancelled and ad_checkout_id is null
        order by kind, title, id limit 100
      ) eligible
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_storefront_cleanup(uuid,text,text,uuid,text) from public, anon;
grant execute on function public.admin_storefront_cleanup(uuid,text,text,uuid,text) to authenticated;
