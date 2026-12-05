"""Publish a bounded, resumable batch of eligible municipalities on an external runner."""

import argparse
import json
import os
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError

from ingest import CATEGORIES, GUIDE_CATEGORIES, DirectoryStorage, STORAGE_SETTINGS, build_snapshot, encode, publish, request, storage_missing
from markets import ESTIMATES, FIRST_PULL, PILOT, VINTAGE, eligible_places, load_place

FLORIDA_PRIORITY = (
    "1235000",  # Jacksonville
    "1245000",  # Miami
    "1271000",  # Tampa
    "1253000",  # Orlando
    "1263000",  # St. Petersburg
    "1270600",  # Tallahassee
    "1264175",  # Sarasota
    "1247625",  # Naples
)

CHECKPOINT = "rollout/v1/checkpoint.json"
CHECKPOINT_SCHEMA = 3
RETRY_AFTER_SECONDS = 7 * 24 * 3600
REFRESH_AFTER_SECONDS = 180 * 24 * 3600


def select_batch(places, checkpoint, size, now):
    states = checkpoint["markets"]
    priority = {key: index for index, key in enumerate(FLORIDA_PRIORITY)}
    unseen = []
    due = []
    for geoid in places:
        previous = states.get(geoid)
        if previous is None:
            unseen.append(geoid)
        elif previous["next_attempt"] <= now:
            due.append(geoid)
    unseen.sort(key=lambda key: (priority.get(key, len(priority)), places[key]["population"], key))
    due.sort(key=lambda key: (priority.get(key, len(priority)), states[key]["next_attempt"], key))
    florida_unseen = [key for key in unseen if key.startswith("12")]
    if florida_unseen:
        # Finish the first pass through Florida before picking another state.
        florida_due = [key for key in due if key.startswith("12")]
        return (florida_unseen + florida_due)[:size]
    # Reserve one slot for old work if it is due. Give first-time pulls the rest.
    revisit_count = 1 if due and unseen and size > 1 else 0
    if size == 1 and due and unseen and checkpoint["runs"] % 4 == 3:
        revisit_count = 1
    new = unseen[:size - revisit_count]
    return new + due[:size - len(new)]


def read_checkpoint(storage):
    if storage:
        try:
            data = json.loads(storage.read("directory-source", CHECKPOINT, fresh=True))
        except HTTPError as error:
            if not storage_missing(error):
                raise
        else:
            if data.get("schema") not in {1, 2, CHECKPOINT_SCHEMA} or not isinstance(data.get("markets"), dict) or type(data.get("runs")) is not int:
                raise ValueError("Invalid directory rollout checkpoint")
            if data["schema"] == CHECKPOINT_SCHEMA and data.get("vintage") == VINTAGE:
                return data
    data = {"schema": CHECKPOINT_SCHEMA, "vintage": VINTAGE, "runs": 0, "markets": {}}
    if storage:
        for slug in FIRST_PULL:
            geoid, _ = PILOT[slug]
            try:
                manifest = json.loads(storage.read("directory-public", f"v1/{slug}/manifest.json"))
            except HTTPError as error:
                if not storage_missing(error):
                    raise
            else:
                if manifest.get("market", {}).get("geoid") == geoid and manifest.get("listing_count", 0) > 0:
                    fetched = datetime.fromisoformat(manifest["fetched_at"]).timestamp()
                    data["markets"][geoid] = {"next_attempt": int(fetched) + REFRESH_AFTER_SECONDS}
    return data


def run(size, output, storage=None, delay=20, refresh_geoids=()):
    places = eligible_places(request(f"{ESTIMATES}/sub-est{VINTAGE}.csv"))
    if len(places) < 1000:
        raise ValueError("Incomplete national Census registry")
    checkpoint = read_checkpoint(storage)
    from town_publication import enrich_snapshot, expire_stored_events, publication_enabled, refresh_due_guides, update_sitemap

    town_pages = publication_enabled()
    pending_pages = checkpoint.setdefault("town_sitemap_pending", [])
    deadlines = checkpoint.setdefault("town_event_deadlines", {})
    guide_refreshes = checkpoint.setdefault("town_guide_refreshes", {})
    if len(refresh_geoids) > 16 or any(geoid not in places for geoid in refresh_geoids):
        raise ValueError("A targeted refresh needs up to 16 eligible Census GEOIDs")
    selected = list(dict.fromkeys(refresh_geoids)) if refresh_geoids else select_batch(
        places, checkpoint, size, time.time()
    )
    print("Selected municipality IDs: " + (", ".join(selected) or "none"), flush=True)
    pilot_slugs = {geoid: slug for slug, (geoid, _) in PILOT.items()}
    checkpoint["runs"] += 1
    failures = 0
    tiger_archives = {}

    def request_boundary(url):
        if url not in tiger_archives:
            tiger_archives[url] = request(url)
        return tiger_archives[url]

    def record(geoid, error=None):
        nonlocal failures
        if error is not None:
            print(f"::warning::Census place {geoid} deferred: {type(error).__name__}: {error}", flush=True)
            failures += 1
        wait = RETRY_AFTER_SECONDS if error is not None else REFRESH_AFTER_SECONDS
        checkpoint["markets"][geoid] = {"next_attempt": int(time.time()) + wait}
        if storage:
            storage.write("directory-source", CHECKPOINT, encode(checkpoint), manifest=True)

    from extract import download_extract, extract_markets

    groups = defaultdict(list)
    for geoid in selected:
        try:
            entry = load_place(geoid, places, request_boundary, pilot_slugs.get(geoid))
        except (OSError, ValueError, RuntimeError) as error:
            record(geoid, error)
        else:
            groups[geoid[:2]].append(entry)

    extract_dir = output / "extracts"
    for index, entries in enumerate(groups.values()):
        if index:
            time.sleep(delay)
        market = entries[0][0]
        try:
            source = download_extract(market, extract_dir)
            categories = GUIDE_CATEGORIES if town_pages and any(m["slug"] not in PILOT for m, _ in entries) else CATEGORIES
            extracted = list(extract_markets(entries, extract_dir, categories, source=source))
        except (OSError, ValueError, RuntimeError) as error:
            for entry, _ in entries:
                record(entry["geoid"], error)
            continue
        for entry in extracted:
            market = entry[0]
            try:
                snapshot = build_snapshot(market["slug"], output, extracted=entry, guide_venues=town_pages)
                town_ready = False
                if town_pages and market["slug"] not in PILOT:
                    try:
                        town_ready = enrich_snapshot(snapshot, storage, output)
                    except (OSError, ValueError, RuntimeError):
                        print(f"::warning::{market['slug']}: static town page build failed; directory publication continues", flush=True)
                if not town_ready and snapshot[2]["listing_count"] == 0:
                    raise ValueError("No directory listings and venue guide could not be built")
                if storage:
                    publish(*snapshot, storage=storage)
                    if town_ready:
                        slug = market["slug"]
                        if slug not in pending_pages:
                            pending_pages.append(slug)
                        guide_refreshes[slug] = int(time.time()) + 12 * 3600
                        expires = snapshot[2].get("town_events", {}).get("expires_at")
                        if expires:
                            deadlines[slug] = expires
                        else:
                            deadlines.pop(slug, None)
                    print(f"Verified Storage publication: {market['slug']}", flush=True)
                else:
                    print(f"Built snapshot without publishing: {market['slug']}", flush=True)
            except (OSError, ValueError, RuntimeError) as error:
                record(market["geoid"], error)
            else:
                record(market["geoid"])
    sitemap_failure = False
    if storage and (pending_pages or deadlines or guide_refreshes or town_pages):
        if town_pages and not refresh_geoids:
            refresh_due_guides(storage, guide_refreshes, deadlines)
        if deadlines:
            expire_stored_events(storage, deadlines)
        try:
            update_sitemap(storage, pending_pages)
        except (OSError, ValueError, RuntimeError):
            print("::warning::Town sitemap update failed; verified towns remain queued for retry", flush=True)
            sitemap_failure = True
        finally:
            storage.write("directory-source", CHECKPOINT, encode(checkpoint), manifest=True)
    print(f"{len(selected) - failures}/{len(selected)} municipalities completed, "
          f"{len(places) - len(checkpoint['markets'].keys() & places.keys())} awaiting first attempt", flush=True)
    return failures or int(sitemap_failure)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--size", default=3, type=int, choices=range(1, 6))
    parser.add_argument("--output", default=Path("directory-output"), type=Path)
    parser.add_argument("--publish", action="store_true")
    parser.add_argument("--refresh-geoid", action="append", default=[], type=str.strip)
    args = parser.parse_args()
    if os.environ.get("NETLIFY") or os.environ.get("CONTEXT") in {"production", "deploy-preview", "branch-deploy"}:
        parser.error("The directory rollout must run outside Netlify")
    missing = [name for name in STORAGE_SETTINGS if not os.environ.get(name, "").strip()]
    if args.publish and missing:
        parser.error("Missing publishing settings: " + ", ".join(missing))
    storage = DirectoryStorage() if args.publish else None
    raise SystemExit(bool(run(args.size, args.output, storage, refresh_geoids=args.refresh_geoid)))


if __name__ == "__main__":
    main()
