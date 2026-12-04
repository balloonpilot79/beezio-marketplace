"""Publish a bounded, resumable batch of eligible municipalities on an external runner."""

import argparse
import json
import os
import subprocess
import time
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError

from ingest import CATEGORIES, DirectoryStorage, STORAGE_SETTINGS, build_snapshot, encode, publish, request, storage_missing
from markets import ESTIMATES, FIRST_PULL, PILOT, VINTAGE, eligible_places, load_place

CHECKPOINT = "rollout/v1/checkpoint.json"
CHECKPOINT_SCHEMA = 3
RETRY_AFTER_SECONDS = 7 * 24 * 3600
REFRESH_AFTER_SECONDS = 180 * 24 * 3600


def select_batch(places, checkpoint, size, now):
    states = checkpoint["markets"]
    pilot = [PILOT[slug][0] for slug in FIRST_PULL]
    priority = {key: index for index, key in enumerate(pilot)}
    unseen = []
    due = []
    for geoid in places:
        previous = states.get(geoid)
        if previous is None:
            unseen.append(geoid)
        elif previous["next_attempt"] <= now:
            due.append(geoid)
    unseen.sort(key=lambda key: (priority.get(key, len(priority)), places[key]["population"], key))
    due.sort(key=lambda key: (states[key]["next_attempt"], key))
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


def build_market(market, boundary, output, extract_dir):
    try:
        return build_snapshot(market["slug"], output, place=(market, boundary))
    except ValueError as error:
        if not str(error).startswith(("Overpass batch ", "Empty market ")):
            raise
        print(f"{market['slug']}: {error}; trying regional OSM extract", flush=True)
    from extract import extract_markets, extract_name

    name = extract_name(market)
    extract_dir.mkdir(parents=True, exist_ok=True)
    archive = extract_dir / (name + ".osm.pbf")
    if not archive.exists():
        download = archive.with_suffix(".tmp")
        root = f"https://download.geofabrik.de/north-america/us/{name}/"
        url = root + name + "-latest.osm.pbf"
        # Geofabrik returns an HTTP Location even when its archive is available over HTTPS.
        for _ in range(3):
            redirected = subprocess.run([
                "curl", "--head", "--fail", "--silent", "--show-error", "--max-time", "25",
                "--output", os.devnull, "--write-out", "%{redirect_url}", url,
            ], capture_output=True, text=True, check=False)
            if redirected.returncode:
                raise ValueError(f"Geofabrik archive URL could not be resolved (curl {redirected.returncode})")
            if not redirected.stdout:
                break
            url = "https://" + redirected.stdout.removeprefix("http://").removeprefix("https://")
            if not url.startswith(root):
                raise ValueError("Geofabrik archive redirect left the expected state path")
        else:
            raise ValueError("Too many Geofabrik archive redirects")
        result = subprocess.run([
            "curl", "--proto", "=https",
            "--fail", "--silent", "--show-error", "--connect-timeout", "20", "--max-time", "480",
            "--speed-time", "60", "--speed-limit", "1024", "--max-filesize", "3500000000",
            "--output", str(download), url,
        ], check=False)
        if result.returncode:
            download.unlink(missing_ok=True)
            raise ValueError(f"Geofabrik state extract could not be downloaded (curl {result.returncode})")
        download.replace(archive)
    (entry,) = extract_markets([(market, boundary)], extract_dir, CATEGORIES)
    return build_snapshot(market["slug"], output, extracted=entry)


def run(size, output, storage=None, delay=20):
    places = eligible_places(request(f"{ESTIMATES}/sub-est{VINTAGE}.csv"))
    if len(places) < 1000:
        raise ValueError("Incomplete national Census registry")
    checkpoint = read_checkpoint(storage)
    selected = select_batch(places, checkpoint, size, time.time())
    pilot_slugs = {geoid: slug for slug, (geoid, _) in PILOT.items()}
    checkpoint["runs"] += 1
    failures = 0
    tiger_archives = {}

    def request_boundary(url):
        if url not in tiger_archives:
            tiger_archives[url] = request(url)
        return tiger_archives[url]

    for index, geoid in enumerate(selected):
        if index:
            time.sleep(delay)
        try:
            market, boundary = load_place(geoid, places, request_boundary, pilot_slugs.get(geoid))
            snapshot = build_market(market, boundary, output, output / "extracts")
            if storage:
                publish(*snapshot, storage=storage)
        except (OSError, ValueError, RuntimeError) as error:
            print(f"::warning::Census place {geoid} deferred: {type(error).__name__}: {error}", flush=True)
            failures += 1
            wait = RETRY_AFTER_SECONDS
        else:
            wait = REFRESH_AFTER_SECONDS
        checkpoint["markets"][geoid] = {"next_attempt": int(time.time()) + wait}
        if storage:
            storage.write("directory-source", CHECKPOINT, encode(checkpoint), manifest=True)
    print(f"{len(selected) - failures}/{len(selected)} municipalities completed, "
          f"{len(places) - len(checkpoint['markets'].keys() & places.keys())} awaiting first attempt", flush=True)
    return failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--size", default=3, type=int, choices=range(1, 6))
    parser.add_argument("--output", default=Path("directory-output"), type=Path)
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    if os.environ.get("NETLIFY") or os.environ.get("CONTEXT") in {"production", "deploy-preview", "branch-deploy"}:
        parser.error("The directory rollout must run outside Netlify")
    missing = [name for name in STORAGE_SETTINGS if not os.environ.get(name, "").strip()]
    if args.publish and missing:
        parser.error("Missing publishing settings: " + ", ".join(missing))
    raise SystemExit(bool(run(args.size, args.output, DirectoryStorage() if args.publish else None)))


if __name__ == "__main__":
    main()
