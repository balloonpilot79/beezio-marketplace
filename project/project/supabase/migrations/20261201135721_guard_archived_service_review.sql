-- A staff review racing with seller removal must not revive an archived tier.
create or replace function public.review_service_offer(p_product_id uuid, p_staff_id uuid, p_details jsonb, p_approve boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  p public.products%rowtype;
begin
  select * into p from public.products where id = p_product_id and service_details = p_details for update;
  if not found or p.status = 'archived' then return false; end if;
  if p_approve then
    insert into public.service_provider_approvals(seller_id, approved_by) values (p.seller_id, p_staff_id)
    on conflict (seller_id) do nothing;
  end if;
  insert into public.service_offer_approvals(product_id, approved_details, active, reviewed_at, reviewed_by)
  values (p_product_id, p_details, p_approve, clock_timestamp(), p_staff_id)
  on conflict (product_id) do update set approved_details = excluded.approved_details,
    active = excluded.active, reviewed_at = excluded.reviewed_at, reviewed_by = excluded.reviewed_by;
  update public.products set is_active = p_approve, is_promotable = p_approve and coalesce(p.affiliate_enabled, false),
    status = (jsonb_populate_record(null::public.products,
      jsonb_build_object('status', case when p_approve then 'active' else 'draft' end))).status,
    direct_marketplace_listing = p_approve and not coalesce(p.affiliate_enabled, false)
  where id = p_product_id;
  return true;
end;
$$;
