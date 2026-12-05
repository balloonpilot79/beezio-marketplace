# Beezio front door, free directory claim, and referral rollout

## Staged first slice

- `src/AppWorking.tsx`, `src/pages/FrontDoorPage.tsx`, `shared/publicLandingPages.json`, `scripts/build-recruitment-pages.mjs`: the three doors, initial HTML, compact entry navigation and public routes. The existing community homepage remains available at /home and from location links.
- `src/pages/MarketplacePageDual.tsx` (the active marketplace component): local, state and nationwide scopes plus links to the existing real-estate and vehicle search views.
- `src/components/TownMapBusinesses.tsx`, `src/pages/DirectoryClaimPage.tsx`, `src/pages/SignUpPage.tsx`: a per-listing link into no-card claim, location and listing reference across signup, and the original ownership review. New profiles use the existing community signup. Paid upgrades stay in the existing approved-claim dashboard.
- `shared/searchMetadata.ts`: reserve the public paths so direct navigation does not enter storefront resolution.
- No production SQL or PayPal configuration change for this slice.

## Phase 2: Free claim and paid permissions

Claims start free with no payment method. After ownership review, the existing publication path attaches a directory profile. The basic editor supports the business name (from the submitted/claimed listing), public address, phone, hours, category, and one website or booking URL. Owners initiate a paid upgrade separately from My Business Claims.

An approved claim, linked owner profile, an actual PayPal subscription ID, a Growth or Dominance plan, and PayPal status ACTIVE are all required. The database source of truth is the existing `directory_business_claims.status` and `directory_memberships.plan` / `paypal_status`; the browser cannot grant access. Pending approval, suspension, cancellation and free status are not entitled.

Phase 2 migrations, in order, for an isolated staging database or the approved release, never an unreviewed production application:

1. `20261205195700_directory_powerhouse_entitlements.sql`: shared verifier and database catalog entry gate. Approved and pending directory claim accounts need an active qualifying subscription to add or reactivate catalog products. Existing marketplace products and independent sellers are preserved. Stock, deactivation, order fulfillment, and payout operations are not gated. No product-count plan cap.
2. `20261205195820_powerhouse_classified_inventory.sql`: verified brokers and dealerships with Powerhouse can import and refresh owner-supplied JSON inventory by stable item ID. Existing manual listings continue. Inventory runs through existing listing moderation, not direct publication.
3. `20261205195830_directory_powerhouse_placements.sql`: gates new featured and Top-of-Town placements, and allows active subscribers into automatic Daily Town Deal selection. Current placements and already initiated/captured legacy payments retain their original reconciliation path. Basic directory profiles, ordinary deals, towns and marketplace routes remain.

### Netlify and PayPal preview

Use an isolated Supabase project with the preceding Beezio migrations plus the three Phase 2 migrations. Do not point a sandbox approval or webhook at live Supabase. In the deploy preview's server context, use `DIRECTORY_PAYPAL_MODE=sandbox`, `DIRECTORY_PAYPAL_SANDBOX_RETURN_ORIGIN` for the exact preview origin, `DIRECTORY_PAYPAL_SANDBOX_DB_REF`, and matching isolated Supabase URL/credentials. The browser's Supabase URL must use the same isolated ref. Supply sandbox-only Client ID, Client Secret, Webhook ID, Growth plan ID and Dominance plan ID with the `DIRECTORY_PAYPAL_SANDBOX_` prefix. The sandbox plans should match the existing USD prices and monthly recurring rules. Register the sandbox webhook to this preview only. Use a sandbox buyer; never submit a live subscription. Live credentials are not used by the preview. Existing payouts are production-only and are not a preview test action.

Check the real claim-to-upgrade flow on that preview and record the resulting claim/checkout, pending state, webhook activation, both tier permissions, replay/idempotency, cancellation/suspension, and regression checks for existing one-time purchases without any real charges. Isolated PostgreSQL and handler integration tests can verify code and migrations without credentials; they do not replace a provider-delivered sandbox webhook.
## SQL audited against production

- Claim workflow: `public.directory_business_claims.status` already has pending/approved/rejected values. The owner relationship is `directory_crm_businesses.owner_profile_id`. No `claim_status` column is needed.
- Tier: `public.directory_memberships.plan` already has free/growth/dominance values. No `subscription_tier` column is needed.
- Referral: `public.profiles.recruited_by_influencer_id`, `buyer_influencer_referrals`, and the directory claim/payment records are established relationships with different semantics. The audit found no general immutable affiliate attribution column and no public table named `businesses`. Use the canonical profile relationship; do not duplicate it across two writable tables.
- Phase 3 foundational SQL is shown below for review. Do not apply it in isolation: land it with the audited, trusted signup writer. The app must never accept a raw affiliate ID as authority to modify a profile. Validate the token, referrer program eligibility and non-self attribution server-side. Do not automatically migrate mismatched attribution systems or reassign existing PayPal referral contracts.

```sql
begin;
alter table public.profiles
  add column referred_by_affiliate_id uuid
  references public.profiles(id) on delete set null,
  add constraint profiles_not_own_affiliate_referrer
    check (referred_by_affiliate_id is distinct from id);

create function public.protect_profile_affiliate_referrer()
returns trigger language plpgsql security invoker
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.referred_by_affiliate_id is not null
       and current_user not in ('postgres', 'supabase_admin', 'service_role') then
      raise exception 'Affiliate attribution is written by verified signup only' using errcode = '42501';
    end if;
  elsif old.referred_by_affiliate_id is distinct from new.referred_by_affiliate_id then
    if current_user not in ('postgres', 'supabase_admin', 'service_role') then
      raise exception 'Affiliate attribution is written by verified signup only' using errcode = '42501';
    end if;
    -- An existing referral is immutable, except when its FK is nulled by account deletion.
    if old.referred_by_affiliate_id is not null and (
      new.referred_by_affiliate_id is not null or exists (
        select 1 from public.profiles p where p.id = old.referred_by_affiliate_id
      )
    ) then
      raise exception 'Affiliate attribution is permanent' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_profile_affiliate_referrer() from public;
create trigger protect_profile_affiliate_referrer
before insert or update of referred_by_affiliate_id on public.profiles
for each row execute function public.protect_profile_affiliate_referrer();
commit;
```

## Later release gates

1. Verify Phase 1 and all Phase 2 gates on Netlify, including direct visits, both PayPal approval flows without charging, signed webhook rejection for invalid delivery in test, and independent verification review for a claim.
2. Phase 3: implement validated first-touch cookie/storage handling, signup attribution across entry routes, and checkout reading the permanent profile attribution for new agreements. Retain existing signed webhook checks, idempotency, no payment on unpaid upgrades, refund handling and hold periods. Track product commissions separately from qualifying subscription renewals. Static town pages need an HTTP-level persistence strategy without runtime database reads; do not add a client database query there.
3. Phase 4: add owner-attributed links on storefronts, verified profile and listing routes only when a trusted eligible share code is available. Log in/signup to earn; never promise commission on a classified lead or outside transaction.
4. Phase 5: use build-time data with the existing static town guide publisher for opted-in paid/approved, in-town, available offers; preserve real business content and the free listing CTA. Never invent offers, deals or a revenue guarantee.
