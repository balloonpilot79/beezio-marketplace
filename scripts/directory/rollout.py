"""Publish a bounded, resumable batch of eligible municipalities on an external runner."""

import argparse
import json
import os
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError

from ingest import CATEGORIES, DirectoryStorage, STORAGE_SETTINGS, build_snapshot, encode, fetch_overpass, publish, request, storage_missing
from markets import FIRST_PULL, PILOT, VINTAGE, STATE_ABBREVIATIONS, load_national_places, load_place
from powerhouse_spotlight import attach_spotlight, refresh_spotlights
from indexnow import configured_key, PENDING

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


def select_batch(places, checkpoint, size, now, covered_states=None):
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
    if covered_states is not None:
        # Cover all 50 states before concentrating more towns in one state.
        # Use the verified published site index, not attempted checkpoint rows.
        # At most one municipality per missing state per bounded batch. Prefer
        # mid-size communities, avoiding very large extractions when possible.
        missing = {}
        for key in unseen + due:
            state = STATE_ABBREVIATIONS.get(key[:2])
            if not state or state in covered_states:
                continue
            missing.setdefault(state, []).append(key)
        first = []
        for state in sorted(missing):
            choices = missing[state]
            first.append(min(choices, key=lambda key: (
                key not in unseen, not 10_000 <= places[key]["population"] <= 100_000,
                -places[key]["population"] if places[key]["population"] <= 100_000 else places[key]["population"], key)))
            if len(first) == size:
                return first
        if first:
            # Complete the batch with ordinary first-time and due candidates.
            remaining = [key for key in unseen + due if key not in first]
            return (first + remaining)[:size]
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


def run(size, output, storage=None, delay=20, refresh_geoids=(), *, receipt_observer=None):
    # Review-only injection point; the CLI and scheduled workflow never supply it.
    if receipt_observer is not None and (storage is None or refresh_geoids or not 1 <= size <= 3):
        raise ValueError("Receipt review requires the existing bounded three-town publisher shape")
    if receipt_observer is not None:
        receipt_observer.require_fixture_storage(storage)
    places = load_national_places(request, include_hawaii=os.environ.get("DIRECTORY_HAWAII_CDP_ENABLED") == "true")
    if len(places) < 1000:
        raise ValueError("Incomplete national Census registry")
    checkpoint = read_checkpoint(storage)
    indexnow_options = {"indexnow_pending": checkpoint.setdefault(PENDING, [])} if storage and configured_key() else {}
    if len(refresh_geoids) > 16 or any(geoid not in places for geoid in refresh_geoids):
        raise ValueError("A targeted refresh needs up to 16 eligible Census GEOIDs")
    covered_states = None
    if storage is not None and not refresh_geoids:
        try:
            index = json.loads(storage.read("directory-public", "v1/site-index/manifest.json", fresh=True))
            counts = index.get("states")
            if index.get("schema") == 1 and isinstance(counts, dict) and all(
                key in STATE_ABBREVIATIONS.values() and type(value) is int and value > 0
                for key, value in counts.items()
            ):
                covered_states = set(counts)
                print(f"Coverage-first rollout: {len(covered_states)} states currently published", flush=True)
        except (OSError, ValueError, RuntimeError):
            # Keep the proven rollout behavior if verified inventory is unavailable.
            print("::warning::Verified state inventory unavailable; using existing town order", flush=True)
    selected = list(dict.fromkeys(refresh_geoids)) if refresh_geoids else select_batch(
        places, checkpoint, size, time.time(), covered_states=covered_states
    )
    if receipt_observer is not None:
        receipt_observer.start(places, selected)
    print("Selected municipality IDs: " + (", ".join(selected) or "none"), flush=True)
    pilot_slugs = {geoid: slug for slug, (geoid, _) in PILOT.items()}
    checkpoint["runs"] += 1
    failures = 0
    tiger_archives = {}
    published_spotlights = set()
    spotlight_enabled = storage is not None and os.environ.get("DIRECTORY_POWERHOUSE_SPOTLIGHT_ENABLED") == "true"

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
        if receipt_observer is not None:
            receipt_observer.record(geoid, error)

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
    # Archive extracts remain primary. If unavailable, use the existing bounded
    # OSM query service sequentially; stop further fallback on any failure.
    fallback_open = True
    for index, entries in enumerate(groups.values()):
        if index:
            time.sleep(delay)
        market = entries[0][0]
        try:
            source = download_extract(market, extract_dir)
            extracted = list(extract_markets(entries, extract_dir, CATEGORIES, source=source))
        except (OSError, ValueError, RuntimeError) as error:
            print(f"::warning::State archive unavailable for {market['state']}; considering bounded town fallback: {error}", flush=True)
            extracted = [(market, boundary, None) for market, boundary in entries]
        for entry in extracted:
            market, boundary, payload = entry
            if payload is None:
                if not fallback_open:
                    record(market["geoid"], ValueError("Public query fallback deferred after earlier failure"))
                    continue
                try:
                    payload = fetch_overpass(boundary, market["slug"], bounded=True)
                    payload["source_extract"] = {"provider": "OpenStreetMap Overpass", "method": "bounded municipality query"}
                except (OSError, ValueError, RuntimeError) as error:
                    fallback_open = False
                    record(market["geoid"], error)
                    continue
            try:
                snapshot = build_snapshot(market["slug"], output, extracted=(market, boundary, payload))
                if storage:
                    if spotlight_enabled:
                        try:
                            attach_spotlight(storage, market, snapshot[2])
                        except (KeyError, OSError, ValueError, RuntimeError):
                            print(f"::warning::{market['slug']}: paid spotlight deferred; publishing the directory", flush=True)
                        else:
                            published_spotlights.add(market["slug"])
                    if receipt_observer is None:
                        publish(*snapshot, storage=storage, **indexnow_options)
                    else:
                        receipt_observer.publish(publish, snapshot, storage, **indexnow_options)
                    print(f"Verified Storage publication: {market['slug']}", flush=True)
                else:
                    print(f"Built snapshot without publishing: {market['slug']}", flush=True)
            except (OSError, ValueError, RuntimeError) as error:
                record(market["geoid"], error)
            else:
                record(market["geoid"])
    if spotlight_enabled:
        try:
            cursor = checkpoint.get("powerhouse_spotlight_cursor", "")
            checkpoint["powerhouse_spotlight_cursor"] = refresh_spotlights(storage, cursor, published_spotlights)
            storage.write("directory-source", CHECKPOINT, encode(checkpoint), manifest=True)
        except (KeyError, OSError, ValueError, RuntimeError):
            print("::warning::Paid spotlight rotation deferred; directory rollout was not affected", flush=True)
    print(f"{len(selected) - failures}/{len(selected)} municipalities completed, "
          f"{len(places) - len(checkpoint['markets'].keys() & places.keys())} awaiting first attempt", flush=True)
    if receipt_observer is not None:
        receipt_observer.finish_rollout(failures)
    return failures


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
