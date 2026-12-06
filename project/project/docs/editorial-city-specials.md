# Editorial city specials

This source-linked feed is separate from seller-submitted Beezio promotions and checkout. It lists public offers only. Beezio does not claim merchant approval, exclusivity, redemption, or a sale from a click to the official source.

## Add or refresh a batch

1. Check each offer on the merchant, venue, or official destination bureau site. Confirm its terms apply at the stated address within the real city and state; skip nearby cities and generic chain offers without local confirmation.
2. Append only confirmed offers to `public/data/local-specials.json`. Include an explicit-offset, end-exclusive `startsAt` / `endsAt` in ISO format and the city's IANA `timezone`. Include concise original language, the exact savings or cost, restrictions, and the source link. Do not reuse publisher images without rights.
3. Use separate dated windows for a recurring offer rather than marking it available on days it does not run. Use an `availabilityLabel` for venue terms or local open hours. When a source does not state a purchase deadline, set `endsAt` to the next editorial recheck (no more than seven days out) and do not publicize the recheck date as the expiration. Do not use a benefit's validity window as its purchase deadline. If the source materially changes or can no longer substantiate the offer, remove the entry.
4. Set `verifiedAt` only when the terms have been checked. Run `node scripts/validate-local-specials.mjs` from the app directory (an alternate JSON path is optional). Remove expired windows on refresh. A branch/preview is not confirmation that the live page has changed.
5. Drive traffic only to a verified live city page; confirm the card, redemption instructions, and source link on mobile. Approval requirements still apply to external posting.

The shared static file keeps the first batch inexpensive. Before scaling to hundreds of active cities, partition by canonical city/state and serve separate small city files. Do not scrape or auto-publish unverifiable offers just to fill every town.
