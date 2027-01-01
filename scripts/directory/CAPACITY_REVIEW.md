# Directory rollout: 100 successful new towns/day review (not active)

This review is independent of all coupon and payment branches. It changes no
production workflow, imports, secrets, schema, bucket configuration, data,
schedule, or public routes. Do not turn it on by merging a draft. A later
explicit activation must review the exact production adapter and workflow.
`capacity_review.py` is an offline reference contract and fixture harness,
not a real publisher.

## Evidence and realistic throughput

* Exact-main scheduled run 53011830993, rollout job 164143312679:
  at 17:52:08 UTC Dec 31, 2026, the verified site index reported 45 states;
  selected Carson City (NV), Cranston (RI), Burlington (VT). The logs show
  Geofabrik archives, 373/259/394 listings, verified Storage publication at
  17:52:54 / 17:53:42 / 17:54:31, and final 3/3 at 17:54:34. This one
  healthy 2m26s batch does **not** establish nationwide throughput.
* Prior run 52938479015 initially failed 0/3 (archive DNS failure and
  bounded Overpass 504); failed-job retry succeeded Grand Forks 273,
  Grand Island 249, Concord 419. Failure/coverage-first states/refreshes
  and scheduled-run delays reduce new-town output.
* Current workflow is 12 invocations/day (3 attempts each, theoretical
  36/day). Proposed future cadence `13 * * * *`, size five (already
  permitted by rollout CLI), at most 120 attempts/day; actual target is
  100 **new verified published** towns/day, not attempt count. Reserve due
  retries and preserve coverage-first ordering until all supported states
  have verified towns. Then choose state-local first-time candidates, with
  one due slot when needed. One state archive per selected state per run;
  do not add daily PBF downloads or cache artifacts without quota/provenance
  review. In accelerated mode disable public Overpass fallback rather than
  multiplying calls; archive misses are retryable failures, never blank pages.
* At 306 published directories, 3,122 target leaves 2,816; 100 successes/day
  needs roughly 29 days, 120/day roughly 24 days, assuming no other changes.
  Census eligible registry/checkpoint and sitemap/public directory totals
  are distinct. Do not equate first attempts with newly indexed towns.
* The owner repository is public; standard GitHub-hosted runners in public
  repos are free under current docs, but schedules may be late or dropped.
  Keep the serial publication concurrency group, no cache/artifact bloat,
  no parallel publisher, and no additional paid runner/service.
  [GitHub billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions),
  [schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Storage and egress: stop safely, not a cost promise

The private current account-level estimate was reviewed outside this public
repository. Linear extrapolation formula (old snapshots retained):
current total + (current directory bytes / published-town count) ×
remaining towns. This is a risk estimate, not metered billing, and
excludes later immutable versions or unrelated merchant growth.
The current Free limits are 1 GB storage and 5 GB each of cached and
uncached monthly egress. Storage is measured in GB-hours; actual active
snapshot bytes are a useful conservative guard, not the billing calculation.
[Supabase storage](https://supabase.com/docs/guides/storage/pricing),
[egress](https://supabase.com/docs/guides/platform/manage-your-usage/egress).
The existing restricted directory publisher cannot certify organization-wide
metered usage, and latest monthly egress is **not verified**. Historical
cached traffic warning is not a current meter reading.

The proposed contract holds below 800,000,000 bytes total active storage and
4,000,000,000 bytes in **each** egress meter. Requires fresh, verified
organization-wide Free/no-overrun and billing-period/usage observations (no
older than one hour), with a durable cumulative ledger linked to that
measurement. It deliberately counts repeated writes and reserves both egress
lanes for all worst-case bytes; a failed write retains reservation. Missing
or stale usage, unavailable exact auxiliary bounds, or no fit stops before a
provider write and leaves not-yet-attempted checkpoints unchanged. A new
attestation may only retire the previous ledger when current meter evidence
covers those reservations, never merely at midnight or on a rerun. Direct
visitor traffic and other concurrent project uses still need fresh headroom;
the contract is not a guarantee against uncontrolled growth or delayed meters.

Private archives are immutable and bucket MIME permits JSON only. Proposed
deterministic gzip+base64 **JSON envelope** preserves exact bytes, hash,
original size and embedded source provenance; use only when smaller than
plain JSON. Original .json paths remain untouched; compressed *new* version
objects use .gzip.json siblings, still application/json. Reader verifies
bounded decompression and hash, accepts legacy plain JSON. No gzip assumption
for public pages; they remain the currently validated uncompressed JSON and
object size limits. No dual-writing duplicates or deleting old snapshots
or merchant records. There are no checked-in raw/normalized readers, but
external readers are unknown; this adapter remains disabled until verified.
Use actual measured compression ratios including the JSON envelope; a
hypothetical reduction is not evidence that all towns fit. Test local fixture
compression, then measure representative actual snapshots in an isolated
approved pilot before deciding whether expansion is feasible on Free.

## Activation checklist (separate, exact approval required)

1. Keep current cron and existing writes unchanged. Add a distinct preview
   job that builds one bounded five-town batch with no publish, no Supabase
   write or new artifact quota; use real prior public index/registry only as
   authorized. Verify elapsed time, listings/completeness, exact compressed
   source sizes, public objects, checkpoint transition and source provenance.
2. Supply an account usage reader/verified attestation and durable atomic
   reservation store that survive worker exit and retries. Do not widen the
   existing publisher's credentials or create a paid resource. Validate
   complete auxiliary byte bounds for previous-manifest reads, business/town
   SEO, site-index listings, checkpoint writes, all verification/retry GETs,
   and IndexNow or any external calls. Current site-index/SEO pass also runs
   each batch and must fit; unknown bounds mean hold. Keep public pages and
   index coherent; preserve existing collision, freshness and >30% loss gates.
3. Implement adapter behind explicit default-OFF activation. Reuse validated
   existing build_snapshot outputs and serial publisher. Immutable versioned
   writes precede the one verified public manifest pointer; previous public
   manifest stays intact on pre-pointer errors. Post-pointer response loss
   must reconcile exact version by verified readback before checkpoint updates.
   Partial immutable uploads can remain; reserve them and never treat as live
   or clean them without authorization. No payment or live schema changes.
   Accelerated archive misses defer without Overpass calls. A capacity hold
   leaves unattempted towns eligible, while actual failures retain retry dates.
4. Review exact dedicated release/rollback plan and explicit authorization
   before wiring or changing schedule. Existing main push paths include
   rollout.py/ingest.py/workflow and automatically publish, so those files
   were intentionally NOT edited. The existing directory workflow tests discover the
   new offline fixture tests but there is **no operational effect**.
5. Observe actual new town IDs with verified Storage publication **and** site
   index inclusion; keep attempts, retries, unique net additions and spend
   separate. Start with a bounded one-run pilot before 100/day target. Stop on
   budget/provider/completeness errors and retain checkpoint, rather than
   expand cap or fallback. No promise of nationwide coverage, traffic or cost.
