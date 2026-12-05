# Proposed promotion and classified pricing (not active)

## What customers would pay
- Ordinary directory profiles and normal deal posts stay free.
- A verified business without a paid plan can reserve a Daily Deal spotlight for
  $2 for one local-calendar day, or a Featured Business spot for $5 for seven
  days. Show the dates and final total before payment. No rebilling.
- Growth ($29/month) includes two Daily Deal dates and one Featured week per
  billing cycle. Dominance ($99/month) includes four Daily Deal dates and two
  Featured weeks, plus priority eligibility for Top-of-Town rotation. Paid
  businesses do not pay separate spot fees or automatic overages. Slots are
  subject to availability, with no stacking or duplicate bookings.
- Verified dealers and real estate businesses keep a free directory profile
  and get three active manually entered listings on a new account. Existing
  listings stay published under their current terms. The same Growth plan
  enables unlimited active inventory and bulk imports (existing per-batch/daily
  safety caps still apply); Dominance is optional for visibility. This is
  advertising, not a commission on the vehicle or property sale.

## Requirements before the change can go live
- Treat the paid promotion as a separate reservation, not a charge for posting a
  deal. Show availability, price, and dates first. Use one spot per town/date
  for Daily Deal; reserve before PayPal capture and release on expiration or
  cancellation. Run retries idempotently; never charge if the slot cannot be
  confirmed. For Featured, define a bounded rotation and its current availability.
- In a server transaction, check ownership, town, dates, bounds, and active
  membership before choosing free included placement versus one-time payment.
  If the user is a subscriber, never fall through to a cash checkout. Do not
  re-enable legacy recurring ads. Preserve prior captures and promotions.
- Keep checkout off by default until the new pricing and launch scope are
  approved, and the migration, concurrent bookings, capture/webhook, expiration,
  plan lapses, and non-retroactive listing rules are tested.
- Pay no promoter or affiliate commission on one-time advertising. The 50%
  business-referral offer applies only to qualifying subscription payments;
  normal product affiliate commissions remain separate.
