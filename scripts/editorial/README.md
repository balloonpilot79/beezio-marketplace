# Local content refresh and rights

The scheduled coverage job inventories published city pages, public seller events, and existing specials. It uses the shared public directory index and an optional existing anonymous Supabase credential, not a service key. It cannot write Supabase, publish events, post externally, or change how many cities the directory builds.

The Daytona municipal calendar is a **review-only** subscription. Its [legal notice](https://www.daytonabeach.gov/579/Legal-Notice) restricts commercial reuse of website materials. The site links to the official calendar; it does not copy that feed into public cards. The public Actions artifact contains counts, not the city's candidate entries. Ongoing business events still come from the existing published-only events query.

## Running it

- `python scripts/editorial/local_content_review.py --output coverage.json` writes the public-safe coverage report.
- Adding `--local-candidates` adds source-linked candidate facts for private human review only. Do not commit or upload that output. Reject ambiguous dates, city, admission, offers or reuse rights. A feed that cannot be fetched must not replace the prior set.
- To render an event you have permission to republish, add the verified record to `project/project/src/data/editorial-local-events.json` with schema version 1 and a `publicationBasis` of `owner-opt-in` or `documented-reuse`. Keep written provenance in the review record; no private evidence in the shipped feed. Add or review exact town, IANA timezone and source hostname in the component allowlist. Never promote a review candidate directly.
- Example field shape: `id, city, state, title, venue, startsAt, endsAt, timezone, sourceUrl, sourceLabel, publicationBasis`. Explicit offset timestamps are required. Use only minimal independently confirmed facts, no copy of vendor promotional prose or photos.
- Public cards render only exact-city active windows and linked sources. Their source and type are separate from business events and they do not claim ownership or payment handling. Empty editorial lists do not suppress first-party events.
- Deals are covered by the existing [editorial specials process](../../project/project/docs/editorial-city-specials.md). Official merchant offers have exact location, dates or recheck limits, terms and a public source. There is no verified national deal feed configured; don't turn candidate research into automatic publication or force a deal into an unsupported town.
