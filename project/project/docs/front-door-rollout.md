# Beezio front door, free directory claim, and referral rollout

## Staged first slice

- `src/AppWorking.tsx`, `src/pages/FrontDoorPage.tsx`, `shared/publicLandingPages.json`, `scripts/build-recruitment-pages.mjs`: the three doors, initial HTML, compact entry navigation and public routes. The existing community homepage remains available at /home and from location links.
- `src/pages/MarketplacePageDual.tsx` (the active marketplace component): local, state and nationwide scopes plus links to the existing real-estate and vehicle search views.
- `src/components/TownMapBusinesses.tsx`, `src/pages/DirectoryClaimPage.tsx`, `src/pages/SignUpPage.tsx`: a per-listing link into no-card claim, location and listing reference across signup, and the original ownership review. New profiles use the existing community signup. Paid upgrades stay in the existing approved-claim dashboard.
- `shared/searchMetadata.ts`: reserve the public paths so direct navigation does not enter storefront resolution.
- No production SQL or PayPal configuration change for this slice.

## Before paid entitlements go live

Enforce access on the server, not only by hiding buttons. Source of truth is `public.directory_memberships.plan` and `paypal_status = 'ACTIVE'`, assigned by the verified PayPal webhook. Explicitly cover featured placement, automatic deal placement, full catalog writes and bulk feeds; verify each affected mutation and publisher. Preserve current storefront/catalog rows and approved listings, and preserve ordinary real-estate and vehicle listings while gating bulk feeds. Do not change existing checkout fee splits. Test active, pending, suspended, canceled, duplicate delivery and legacy access paths. Do not advertise a paid feature until its gate and workflow exist. The current PR does not yet introduce those gates.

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
