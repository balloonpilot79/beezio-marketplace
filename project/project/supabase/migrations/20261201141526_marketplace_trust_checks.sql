-- Live checkout creates orders on the server. Browsers can read their orders
-- but cannot write an order that claims to have been paid.
drop policy if exists "Users can insert their own orders" on public.orders;
revoke insert on public.orders from public, anon, authenticated;

create function public.can_review_marketplace_purchase(p_product_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  with viewer as (select auth.uid() as id)
  select exists (
    select 1 from viewer v join auth.users u on u.id = v.id and u.email_confirmed_at is not null
    join public.order_items oi on oi.product_id = p_product_id
    join public.orders o on o.id = oi.order_id
    left join public.profiles buyer on buyer.id = o.buyer_id
    join public.products item on item.id = oi.product_id
    left join public.profiles seller on seller.id = item.seller_id
    where v.id in (o.buyer_id, buyer.user_id, o.user_id, o.digital_buyer_user_id)
      and item.seller_id is distinct from v.id and seller.user_id is distinct from v.id
      and oi.seller_id is distinct from v.id
      and not exists (select 1 from public.profiles sold_by where sold_by.id = oi.seller_id and sold_by.user_id = v.id)
      and lower(coalesce(o.payment_provider, '')) = 'paypal'
      and lower(coalesce(o.payment_status, '')) = 'paid'
      and lower(coalesce(o.status, '')) not in ('refunded', 'reversed', 'cancelled', 'canceled')
      and nullif(trim(o.provider_capture_id), '') is not null
      and exists (
        select 1 from public.order_money_ledger ledger
        where ledger.order_id = o.id and ledger.payee_type = 'beezio'
          and ledger.provider_capture_id = o.provider_capture_id
      )
  );
$$;
revoke all on function public.can_review_marketplace_purchase(uuid) from public, anon;
grant execute on function public.can_review_marketplace_purchase(uuid) to authenticated;

drop policy if exists "Verified buyers create product reviews" on public.product_reviews;
create policy "Verified buyers create product reviews" on public.product_reviews for insert to authenticated
with check (reviewer_user_id = (select auth.uid()) and verified_purchase is true
  and public.can_review_marketplace_purchase(product_id)
  and rating between 1 and 5 and char_length(trim(content)) between 5 and 4000
  and char_length(trim(title)) between 1 and 100);

alter policy "Buyers update own product reviews" on public.product_reviews
with check (reviewer_user_id = (select auth.uid())
  and rating between 1 and 5 and char_length(trim(content)) between 5 and 4000
  and char_length(trim(title)) between 1 and 100);

revoke insert, update on public.product_reviews from public, anon, authenticated;
grant insert (product_id, reviewer_user_id, rating, title, content, verified_purchase),
  update (rating, title, content) on public.product_reviews to authenticated;

create function public.marketplace_verified_review_summary(p_product_id uuid)
returns table(review_count bigint, average_rating numeric)
language sql stable set search_path = '' as $$
  select count(*), coalesce(round(avg(r.rating), 2), 0)
  from public.product_reviews r
  where r.product_id = p_product_id and r.verified_purchase is true;
$$;
revoke all on function public.marketplace_verified_review_summary(uuid) from public;
grant execute on function public.marketplace_verified_review_summary(uuid) to anon, authenticated;

-- Shoppers submit the facts. Beezio sets priority, status and reviewer metadata.
drop policy if exists "Users can report content" on public.reported_content;
drop policy if exists "Admins can update reports" on public.reported_content;
revoke insert, update on public.reported_content from public, anon, authenticated;
alter policy "Admins can view all reports" on public.reported_content
using (exists (select 1 from public.user_roles r where r.user_id = (select auth.uid())
  and r.role = 'admin' and r.is_active));

revoke select on public.reported_content from public, anon, authenticated;
grant select (id, content_type, content_id, reporter_id, reason, description, status, priority,
  created_at, updated_at, resolved_at) on public.reported_content to authenticated;

create index if not exists reported_content_reporter_recent on public.reported_content (reporter_id, created_at desc);

create function public.submit_marketplace_report(p_type text, p_target uuid, p_reason text, p_description text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  reporter uuid := auth.uid();
  report_id uuid;
begin
  if not exists (select 1 from auth.users where id = reporter and email_confirmed_at is not null) then
    raise exception 'Sign in with a confirmed email to report a concern.' using errcode = '42501';
  end if;
  if p_type is null or not (
    (p_type = 'product' and exists (select 1 from public.products where id = p_target and is_active))
    or (p_type = 'review' and exists (select 1 from public.product_reviews where id = p_target))
  ) then
    raise exception 'This item is unavailable.' using errcode = '22023';
  end if;
  if p_reason is null or p_reason not in (
    'inappropriate_content','spam','scam_fraud','counterfeit','violence_hate','adult_content',
    'copyright_violation','misleading_information','harassment','other'
  ) or char_length(coalesce(p_description, '')) > 2000 then
    raise exception 'Choose a reason and keep details under 2,000 characters.' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(reporter::text, 239));
  select id into report_id from public.reported_content where reporter_id = reporter
    and content_type = p_type and content_id = p_target and status in ('pending', 'under_review')
    order by created_at desc limit 1;
  if found then return report_id; end if;

  if (select count(*) from public.reported_content where reporter_id = reporter and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'You reached the daily report limit. Contact Beezio support for urgent concerns.' using errcode = '22023';
  end if;
  insert into public.reported_content (content_type, content_id, reporter_id, reason, description, status, priority)
  values (p_type, p_target, reporter, p_reason, nullif(trim(p_description), ''), 'pending',
    case when p_reason in ('scam_fraud','counterfeit','violence_hate','adult_content') then 'high'
         when p_reason in ('spam','other') then 'low' else 'medium' end)
  returning id into report_id;
  return report_id;
end;
$$;

create function public.can_moderate_marketplace_reports()
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from auth.users u join public.user_roles r on r.user_id = u.id
    where u.id = auth.uid() and u.email_confirmed_at is not null and r.role = 'admin' and r.is_active);
$$;
revoke all on function public.can_moderate_marketplace_reports() from public, anon, authenticated;

create function public.marketplace_report_queue()
returns table (id uuid, content_type text, content_id uuid, product_id uuid, reason text,
  description text, status text, priority text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_moderate_marketplace_reports() then
    raise exception 'An active admin account is required.' using errcode = '42501';
  end if;
  return query
    select report.id, report.content_type, report.content_id,
      case when report.content_type = 'product' then report.content_id else review.product_id end,
      report.reason, report.description, report.status, report.priority, report.created_at
    from public.reported_content report
    left join public.product_reviews review on report.content_type = 'review' and review.id = report.content_id
    where report.status in ('pending', 'under_review')
    order by case report.priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
      report.created_at
    limit 60;
end;
$$;

create function public.review_marketplace_report(p_report_id uuid, p_status text, p_notes text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if not public.can_moderate_marketplace_reports() then
    raise exception 'An active admin account is required.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('under_review', 'resolved', 'dismissed') then
    raise exception 'Choose a report status.' using errcode = '22023';
  end if;
  if p_status in ('resolved', 'dismissed') and char_length(coalesce(trim(p_notes), '')) not between 1 and 2000 then
    raise exception 'Enter a resolution note.' using errcode = '22023';
  end if;

  update public.reported_content set
    status = p_status, assigned_to = actor,
    resolved_by = case when p_status <> 'under_review' then actor end,
    resolved_at = case when p_status <> 'under_review' then now() end,
    resolution_notes = case when p_status <> 'under_review' then trim(p_notes) end
  where id = p_report_id and status in ('pending', 'under_review');
  return found;
end;
$$;

revoke all on function public.submit_marketplace_report(text,uuid,text,text),
  public.review_marketplace_report(uuid,text,text), public.marketplace_report_queue() from public, anon;
grant execute on function public.submit_marketplace_report(text,uuid,text,text),
  public.review_marketplace_report(uuid,text,text), public.marketplace_report_queue() to authenticated;
