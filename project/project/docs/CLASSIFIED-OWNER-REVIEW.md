# Classified owner onboarding (review only)
Parent: e78796be035fb25676ab3a24302a589250b5a226 (#219).
Public property/vehicle marketplaces previously linked straight to the guarded seller workspace.
New seller signup dropped the intended destination because classified routes were absent from the
email-verification continuation allowlist. The intended kind, category and optional normalized browsing
city/state/ZIP now survive signup and sign-in; verified seller bootstrap is required and public share
links still reject private routes. Existing buyer-only registration rules stay in place, including
intentional sign-out and registration with a different email address; no self-granted role.
The real editor uses browsing location as an editable hint, not evidence of an asset's location.
Owner/role/kind changes remount the owner workspace rather than displaying a stale prior owner's editor.
Private owner attestation and professional verification still rely on the existing classified_save RPC.
Only actual supplied photos are accepted by the UI; explicitly confirm rights when changing the
gallery. No external real estate inventory/photos are imported without owner action. Existing
professional bulk-import permission and stable inventory IDs are unchanged.
Ordinary double-clicks are locked synchronously; a transport/ambiguous write response disables
repeat submission and asks the owner to check their list first. An explicit PostgreSQL rejection
permits correction. This is UI protection, not a new globally idempotent database write: cross-tab
or repeated intentional manual creation is not deduplicated at the database layer.
No new listing is shown as approved until existing moderation. The existing public detail page
remains the authority for whether a listing is viewable/shareable. Property and private-owner
vehicle transactions are contact-only; no Beezio regulated transaction checkout.
The historical free/first-five business entitlements, Q1 treatment, paid inventory rules and
all payment feature flags are unchanged. No price change, charge, deployed schema, live owner
account or listing data changed. No activation.
Verification is offline fixture-mounted real CTA, signup, auth-confirm and owner form tests with
network blocked. Existing professional inventory and capacity tests are included. Still needed
before release: actual isolated browser signup/confirmation, professional verification, genuine
photo upload with ownership, moderation approval, contact link and share card, cross-account
denial at the backend. User preview and explicit production approval remain required.
