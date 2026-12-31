"""Refresh a public, state-sharded index from successfully published town manifests."""

import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError

from ingest import DirectoryStorage, encode, request, storage_missing
from markets import STATE_ABBREVIATIONS

BUCKET = "directory-public"
ROOT = "v1/site-index/manifest.json"
STATE_FOLDER = "site-index-state-"
CITY = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
US_CODES = set(STATE_ABBREVIATIONS.values())


def state_path(state):
    return f"v1/{STATE_FOLDER}{state.lower()}/manifest.json"


def fetch_index(storage, path):
    try:
        value = json.loads(storage.read(BUCKET, path, fresh=True))
    except HTTPError as error:
        if storage_missing(error):
            return {}
        raise
    if not isinstance(value, dict) or value.get("schema") != 1:
        raise ValueError(f"Invalid site index object: {path}")
    return value


def list_market_folders(storage):
    found = set()
    size = 100
    for offset in range(0, 10000, size):
        query = {"prefix": "v1", "limit": size, "offset": offset,
                 "sortBy": {"column": "name", "order": "asc"}}
        response = request(f"{storage.base}/storage/v1/object/list/{BUCKET}", encode(query),
                           {**storage.headers, "Content-Type": "application/json"})
        items = json.loads(response)
        if not isinstance(items, list) or len(items) > size:
            raise ValueError("Invalid site index folder listing")
        for item in items:
            slug = item.get("name", "")
            if (item.get("id") is None and isinstance(slug, str)
                    and not slug.startswith((STATE_FOLDER, "town-seo-preview-", "town-seo-nearby-",
                                             "business-seo-sitemap-"))
                    and CITY.fullmatch(slug) and slug[-3:-2] == "-"
                    and slug[-2:].upper() in US_CODES):
                found.add(slug)
        if len(items) < size:
            return found
    raise ValueError("Site index folder listing exceeded safe pagination bound")


def load_town(storage, slug):
    state, city = slug[-2:].upper(), slug[:-3]
    try:
        manifest = json.loads(storage.read(BUCKET, f"v1/{slug}/manifest.json", fresh=True))
    except HTTPError as error:
        if storage_missing(error):
            return None
        raise
    market = manifest.get("market", {})
    label = market.get("name")
    if (manifest.get("schema_version") != 1 or market.get("slug") != slug
            or market.get("state") != state or not isinstance(label, str) or not label.strip()
            or type(manifest.get("listing_count")) is not int or manifest["listing_count"] <= 0):
        return None
    return state, city, label.strip()


def publish_site_index(storage, published_folders=None):
    folders = list_market_folders(storage) if published_folders is None else published_folders.copy()
    previous_root = fetch_index(storage, ROOT)
    previous_states = previous_root.get("states", {})
    if not isinstance(previous_states, dict):
        raise ValueError("Invalid site index state list")
    previous_rows = {}
    by_state = defaultdict(dict)
    for state in sorted(previous_states):
        if state not in US_CODES:
            continue
        data = fetch_index(storage, state_path(state))
        rows = data.get("towns", [])
        previous_rows[state] = rows
        for city, name in rows:
            market = f"{city}-{state.lower()}"
            if market in folders:
                by_state[state][city] = name
                folders.remove(market)
    with ThreadPoolExecutor(max_workers=8) as pool:
        for town in pool.map(lambda slug: load_town(storage, slug), sorted(folders)):
            if town:
                state, city, name = town
                by_state[state][city] = name
    counts = {}
    for state, mapping in sorted(by_state.items()):
        rows = [[city, name] for city, name in sorted(mapping.items())]
        if not rows:
            continue
        serialized = encode({"schema": 1, "state": state, "towns": rows})
        if len(serialized) > 100000:
            raise ValueError(f"Site index shard exceeds its Storage limit: {state}")
        if previous_rows.get(state) != rows:
            storage.write(BUCKET, state_path(state), serialized, manifest=True)
        counts[state] = len(rows)
    if not counts:
        raise ValueError("No published town manifests found; prior index kept")
    if counts != previous_states:
        storage.write(BUCKET, ROOT, encode({"schema": 1, "states": counts}), manifest=True)
    print(f"Verified Site Index: {sum(counts.values())} published towns across {len(counts)} states")


if __name__ == "__main__":
    from town_seo import backfill_public_towns
    storage = DirectoryStorage()
    folders = list_market_folders(storage)
    publish_site_index(storage, folders)
    backfill_public_towns(storage, folders)
    # Already-public directories: versioned storage reads only, no Geofabrik or database query.
    from backfill_business_seo import backfill_existing_markets
    backfill_existing_markets(storage, folders)
    from indexnow import flush_pending
    flush_pending(storage)
