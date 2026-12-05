# Static town guides rollout

New non-pilot directory batches can publish a pre-rendered guide at
`https://beezio.co/towns/<slug>`. The existing `v1/<slug>/manifest.json` carries
the guide HTML and (when available) normalized, short-lived Ticketmaster event
JSON. The request handler reads only that public Storage object; it never
queries a database or Ticketmaster. The original category packs, claim URLs,
and Ottumwa/Oskaloosa/Daytona/Fort Lauderdale pilot paths are preserved.

## Enable after the site deploy

1. Deploy the verified Netlify version before enabling town-page publication.
   The new same-origin guide and sitemap routes must be live first.
2. Apply `20261205141100_directory_publisher_claimed_stores.sql` to the Beezio
   Supabase project. This build-time-only RPC returns approved public listing
   IDs and store URLs to the existing restricted directory publisher.
3. Set the repository Actions variable `DIRECTORY_TOWN_PAGES_ENABLED=true`.
   The next regular successful rollout batch produces guides and appends their
   canonical URLs to the Storage sitemap index. Check /sitemap.xml, a published
   /towns/<slug>, its promoter link, and a claim link. The schedule and
   Geofabrik settings are unchanged.
4. For the event feed, confirm Beezio's intended automated display/caching use
   is covered by [Ticketmaster's developer terms](https://developer.ticketmaster.com/support/terms-of-use/).
   Set `TICKETMASTER_API_KEY` as a GitHub Actions repository **secret**, never
   as a Vite variable or a committed value. Set the separate Actions variable
   `DIRECTORY_TICKETMASTER_APPROVED=true` only after confirming rights.
   Ticket links carry no added Beezio affiliate parameters. Local Promoter
   earnings follow existing Beezio rules, not Ticketmaster imports.
5. After the first successful 3-town batch, compare Actions logs and public
   manifests. Some towns have fewer than three or no qualifying Ticketmaster
   events within 45 miles; guides never invent events and submissions are
   available even without the feed. Only when needed, backfill a previously
   published non-pilot town using the existing targeted GEOID refresh option.

## Expiry and operations

- Events in the initial snapshot last at most 24 hours. Stored lists and HTML
  are pruned by the external workflow on its next successful check. The guide
  switches to a built-in event-free copy at expiry even if GitHub misses a run.
  This version does not refresh event feeds on a daily schedule across every
  town; town-guide listings/CTA stay available.
- Ticketmaster content isn't written into immutable category packs, private raw
  OSM archives, logs, or uploaded CI artifacts. If a takedown is requested,
  remove the town manifest's `town_events` and `town_page.html` immediately
  with the authorized Storage publisher; preserve `town_page.expired_html`
  and the directory fields. Pause Ticketmaster imports until the content can
  stay excluded. The site should display the event-free page after its short
  cache interval. This is not a request to contact any provider.
- A successful directory publish survives provider errors. A sitemap write
  failure is logged and retried from the rollout checkpoint rather than
  republishing or deleting a town. A confirmed claim is excluded from
  claim CTAs at snapshot time; the existing claim endpoint still verifies
  ownership when a claim is submitted.
