Beezio local offer scout — PRIVATE FIRST VERSION (2026-12-29)

Goal: discover factual public coupons/merchant offers for towns already published, with explicit dates and provenance, without writing to Supabase. No invented ads, paid sponsorship, inventory, or merchant endorsement. Existing site displays public offers via project/project/public/data/local-specials.json (version 1). That file is deployed as a static asset, so an actual production update still requires a verified release or separately approved content-only hosting architecture. GitHub commits alone do not update the live site under Netlify's current restriction.

Prototype: get the actual Beezio sitemap once, parse existing town routes, maintain a reviewed first-party source registry (sourceTypes official-merchant, approvedForScout true). The script reads robots.txt, limits fetches, rejects cross-host redirects and large responses, extracts only dated structured Offer records with explicit USD price, holds missing/expired date or seller mismatch, and writes a private candidate/coverage report. No database, GitHub, site, account or billing changes. The coverage report marks all towns without an approved source so no false claim of comprehensive coupon discovery. HTML pages without structured dates/price need a human/source-specific parser; a free universal search API is not assumed. All extracted offers are candidates, not publication-ready. Review actual offer (not ordinary product price), exact local terms, time zones, direct source, image rights, and opt-out/permission requirements. Save reviewed records separately matching existing JSON schema and run the existing validate-local-specials.mjs before any approved release. Existing offers/history preserved; no new sales or checkout claims. Do not use this as a general arbitrary-URL crawler; source registry is manually verified.

Run offline coverage:
python local_offer_scout.py --sitemap sitemap.xml --registry sources.json --out coverage.json
Read approved public merchant pages once:
python local_offer_scout.py --sitemap sitemap.xml --registry sources.json --out first-run.json --live

Next: add more city-specific first-party sources and reviewed source-specific extractors (Chambers, merchants, market organizers), and test repeat scans + duplicate handling. Maintain one bounded run daily / ten-town batches; auto-build review artifacts, not auto-commit to main or use the GitHub scheduler to trigger Netlify production deploys while budget/hosting unresolved. Keep source/date/image metadata, existing URLs, and old offer records. Consider approved static feed-only publication with CDN caching after host decision. No unapproved external source permissions or paid API.

Owner clarification: shopper selects town and merchant (Subway, Burger King, Taco Bell, Arby's, gas station, grocery store) and sees only current redeemable savings there. A chain-wide promo with participating-location language is held until specific store eligibility is known. Store IDs and official store location evidence; avoid spamming copies of generic ads. For fuel, capture cents per gallon, required qualifying spend or membership/app, fuel grade, gallon cap, redemption method, exclusion and actual end date. Love's Harrisonville #616 location confirmed; official 10¢/gal gas and up to 25¢ diesel via app has no stated end date, so hold as an ongoing savings program for separate verified-through editorial display (no invented expiry). Kwik Trip #485 Elkhorn location confirmed, Dec fuel discounts official month ends Dec31, earned rewards expire 30 days and <=30 gallons; verify applicable exact offer and carryover. Circle K Dec17 Fuel Day expired; do not reinsert. Taco Bell Silverton location confirmed; new member free Quesarito through prior to Jan6, app only and participating stores, not verified individual redemption. Affiliate/owner claim remains separate. When Beezio supports an ongoing-program card, distinguish checked-through time we control from merchant's actual offer expiry. Keep one merchant/town grouping keyed by normalized name and specific store ID for later UI; preserve the current rendering until a reviewed design is authorized.

Travel expansion: attraction offers can have explicit regionalStates and generated regionalTownKeys matched from static ZIP centroids to current sitemap towns within 150 straight-line miles, not road time or a guarantee of a day trip. Unknown place/coordinates hold. Separate regional discovery section labels destination city/state and does not put attraction into a recipient town's local offers or index duplicate local content. NationalTravel is explicit, excludes resident-only offers, and allows travel planning from anywhere; travelOnly excludes national-only offers from local lists. Disney spring rooms, Gatorland and Barefoot preview examples are actual source-backed, not bookings or paid ads. Disney hotel offer Jan3–Apr29 select stays not park ticket and subject to availability. Revalidate every source before approved release.

Lodging extension: local hotel or motel offers use the exact property's town. National vacation discovery can include an explicitly approved lodging offer (not a regional day-trip deal). Real preview rows: Daytona Comfort Inn's 15% direct rate LDIREC ends Dec 31; Legacy Vacation Resorts Kissimmee third night free plus half-price resort fees through Mar 31; Hotel Maren Fort Lauderdale up to 17% advance purchase, Hilton Honors, non-refundable, through Mar 31. Official destination listings are linked and factual offer terms paraphrased; no tourism images copied. Source registry now covers eleven published town routes, not all 258; chain store matches remain held unless eligibility confirmed. Weekly review-only GitHub workflow will run automatically after approval and installation. Actual publication requires review of newly discovered offers and an approved release; expires automatically in the app. A weekly review workflow is not the same as automatic publication.

Dec 29 restaurant additions: Daytona Bubba Gump complimentary dip with entrée through Dec 31 (say Daytona CVB), Dick's Last Resort convention attendees only 20% through 2027; Kissimmee Susana's Café 15% off first online order through Dec 31; Fort Lauderdale Bo's Beach event-badge 20% off food through Aug 18, 2027. Seven reviewed tourism pages can now be rechecked by the source-specific evidence matcher: merchant, exact local scope, existing offer window and explicit savings/restriction phrases must remain present; changed wording/dates or source access failure is held, never auto-renewed. Public official source facts only, no copied flyer artwork. This is still staged; no new public release or ongoing charges.

Dec 29 evening: exact store-selected Publix landing pages plus official store address pages were verified for Daytona Beach (1664), Kissimmee (707), Fort Lauderdale (1094), and Orlando (1131). Preview cards show one $5 off $20+ new-member in-store welcome offer per town, not a universal coupon. Conservative local signup cutoff Dec 31 2026; not the redemption deadline; check Club Publix account for terms. Official Club page reports 2027 but do not extend until local selected store page updates. New source-specific adapter rechecks location store ID, address and all exact current offer words; changing or missing dates or timeout holds. Three actual adapter rechecks succeeded, Orlando second network fetch timed out after initial proof; Tampa/Jacksonville official pages identified but direct fetch timed out and no preview rows were added. CTA asks interested businesses to message Beezio without making paid placement or traffic guarantees. Preview only and review-only automation, no live deploy.

### Nationwide corporate source expansion and local owner participation
- Every live sitemap town without a current corporate coupon receives a research queue with six types of intent: restaurant, fast food, grocery, fuel, accommodation and attraction. This is a queue, not fabricated offer content.
- `discover_coupon_sources.py` performs bounded, permitted first-party source discovery. The Publix adapter verifies exact store URL, store number, name, address and postal city, then checks the actual store-selected campaign, eligibility and explicit cutoff. A changed/mismatched/undated/expired source stays held. Newly matched candidates remain review only.
- `corporate_directory_export.py` accepts an already downloaded public directory artifact. It reads only the existing local JSON files, matches explicitly reviewed corporate names to approved official domains, and produces website leads without any new Supabase or map API reads. An OSM website association alone does not prove current coupons or store-level redemption. Independent merchants do not enter external discovery.
- Daily corporate gap discovery and weekly source review are staged GitHub workflows. The daily job rotates through candidates, reuses an existing recent public directory artifact when present, and writes review reports only. There is no automatic deploy or database mutation. Native merchant-authored deals remain independent of the automated chain feed, and archived external independent store offer records are retained but excluded from customer coupon views.
- Current seed coverage remains incomplete. No directory artifact means discovery uses the explicit corporate/store and regional tourism source seeds only. Expand through proven official pages. Never scrape logged-in merchant apps or generate fictitious offers for uncovered cities.

### One shared corporate brand list (restaurants, fuel, grocery, lodging, attractions)
`chain-sources.json` is the source registry. The daily gap workflow reads each
official site at most once per batch and joins the results against the
existing public directory snapshot, rather than requesting the same chain
site for every town. Matches are location discovery leads, not verified
coupon eligibility; corporate campaigns with changed terms, missing dates,
or account-specific restrictions remain in review. Only the independently
verified store and date pipeline may add a dated local coupon. The separate
national catalog uses clearly labeled official rewards/programs and offer
finders, with review-by dates for undated advertised benefits. No external
independent merchant coupons are automatically imported. No Supabase access,
paid API or site deploy is needed to run discovery.

### Six genuine local campaigns per town (coverage and gap discovery)

The coverage artifact's target is six distinct currently active, reviewed
corporate **exact-local dated campaigns** per existing town. Branch duplicates
and repeated campaign titles/price terms do not fill the target; disabled,
expired, past-14-day evidence, invalid location/source, reported codes/finder
rows and travel-only offers do not count. Exact and nearby verified menu
campaigns (one per shared menu campaign, not one per price tier), scoped regional
attractions and national travel are separate fields. Nationwide everyday
catalog counts remain unavailable in this audit; chain directory matches
or national availability do not independently verify local redemption.
No measure of consumer preference, live merchant posts or sales is implied.

`needsLocalOffers` now means fewer than six, not zero.
`withoutDatedLocalOffers` still means exactly zero, while `belowLocalTarget`
and `totalLocalShortfall` expose actual depth gaps. Existing discovery uses this
numeric shortfall to prioritize sources and shared chain checks, with at least
one quarter (minimum one) of the existing batch allocated to a rotating
all-source window; this gives lower-gap towns and sources a turn. The existing
directory export, request caps, cadence and publication/review gates remain.
This is discovery scheduling and reporting, not automatic publication or proof
of six eligible deals. An omitted/absent directory export is not proof a
chain is absent. The gap workflow uses checked-in feed evidence; the weekly
release report reads its newly validated refreshed data.

Longstanding free public attraction access must use explicit `permanentFreeAccess: true` in the reviewed feed row and matching `reviewCandidate`. It remains discoverable and subject to the same 14-day evidence refresh, but is counted as `permanentFreeLocalAttractions`, not one of the six promotional/conditional savings. Recurring limited free-admission hours and eligibility-based admission reductions remain genuine savings. The audit deduplicates both categories by campaign identity.
