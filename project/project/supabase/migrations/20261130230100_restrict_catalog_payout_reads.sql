-- Keep the existing permissive policies for status and owner access. This
-- restrictive policy adds the authorization required to read the source row.
create policy "Catalog source rows require payout authorization"
on public.products as restrictive for select to authenticated
using (
  (select auth.uid()) is not null and (
    seller_id = (select auth.uid())
    or exists (
      select 1 from public.profiles p
      where p.id = products.seller_id and p.user_id = (select auth.uid())
    )
    or (select public.is_beezio_admin())
    or (
      affiliate_enabled is true and is_promotable is true
      and status = 'active' and is_active is true
      and (select beezio_security.beezio_email_is_confirmed())
      and exists (
        select 1 from public.user_roles r
        where r.user_id = (select auth.uid()) and r.is_active
          and r.role in ('affiliate', 'partner')
      )
    )
  )
);

create policy "Variant source rows require payout authorization"
on public.product_variants as restrictive for select to anon, authenticated
using (exists (select 1 from public.products p where p.id = product_variants.product_id));

create policy "Anonymous shoppers use the buyer catalog"
on public.products as restrictive for select to anon using (false);
