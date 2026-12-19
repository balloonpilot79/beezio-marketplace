"""Publish a crawlable town preview after its real directory pages exist."""

import json
import re
import unicodedata
from urllib.error import HTTPError

BUCKET = "directory-public"
ROOT = "v1/town-seo-sitemap/manifest.json"
MIN_ROWS = 15
PREVIEW_LIMIT = 24
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}")
SOURCE_ID = re.compile(r"(?:node|way|relation)-\d+")


def preview_path(slug):
    return f"v1/town-seo-preview-{slug}/manifest.json"


def geo_path(state):
    return f"v1/town-seo-nearby-{state.lower()}/manifest.json"


def market_point(market):
    point = market.get("point") or {}
    lat, lon = point.get("lat"), point.get("lon")
    if type(lat) in (float, int) and type(lon) in (float, int) and -90 <= lat <= 90 and -180 <= lon <= 180:
        return [round(lat, 6), round(lon, 6)]
    return None


def fingerprint(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold()) if c.isalnum())


def build_preview(manifest, read_page):
    market = manifest["market"]
    slug, name, state = market["slug"], market["name"], market["state"]
    rows, ids, addresses = [], set(), {}
    version = manifest.get("version", "")
    if not re.fullmatch(r"[a-f0-9]{24}", version):
        raise ValueError(f"Invalid town snapshot version: {slug}")
    preferred = ("restaurants", "retail", "things-to-do", "services", "lodging",
                 "automotive", "vehicles", "real-estate")
    rank = {category: i for i, category in enumerate(preferred)}

    def local_rows(category, group):
        if not re.fullmatch(r"[a-z-]+", category):
            raise ValueError(f"Invalid town category: {slug}")
        for i, path in enumerate(group["pages"], start=1):
            if path != f"{version}/{category}/{i}.json":
                raise ValueError(f"Invalid town page path: {slug}")
            for row in json.loads(read_page(path)):
                source_id, label = row.get("id", ""), row.get("name", "")
                addr = row.get("address") or {}
                if not (SOURCE_ID.fullmatch(source_id) and isinstance(label, str)
                        and 0 < len(label.strip()) <= 200 and addr.get("city") == name
                        and addr.get("region") == state):
                    continue
                street = addr.get("line1") or ""
                key, street_key = fingerprint(label), fingerprint(street)
                prior = addresses.get(key, set())
                if source_id in ids or prior and (not street_key or "" in prior or street_key in prior):
                    continue
                ids.add(source_id)
                addresses.setdefault(key, set()).add(street_key)
                yield [label.strip(), category, street[:180]]

    # Sample one per category each round so a deep automotive inventory
    # cannot crowd every other category out of the crawlable town preview.
    groups = manifest["categories"]
    pending = [local_rows(category, groups[category])
               for category in sorted(groups, key=lambda c: (rank.get(c, len(rank)), c))]
    while pending and len(rows) < PREVIEW_LIMIT:
        remaining = []
        for group in pending:
            row = next(group, None)
            if row is not None:
                rows.append(row)
                remaining.append(group)
                if len(rows) >= PREVIEW_LIMIT:
                    break
        pending = remaining
    return {"schema": 1, "slug": slug, "name": name, "state": state, "point": market_point(market), "rows": rows}


def read_sitemap(storage):
    from ingest import storage_missing
    try:
        data = json.loads(storage.read(BUCKET, ROOT, fresh=True))
    except HTTPError as error:
        if storage_missing(error):
            return {}
        raise
    if data.get("schema") != 1 or not isinstance(data.get("processed"), dict):
        raise ValueError("Invalid SEO sitemap catalog")
    return data["processed"]


def write_sitemap(storage, status):
    from ingest import encode
    payload = encode({"schema": 1, "processed": status})
    if len(payload) >= 100000:
        raise ValueError("Town SEO sitemap catalog requires sharding")
    storage.write(BUCKET, ROOT, payload, manifest=True)


def update_geo_index(storage, preview):
    from ingest import encode, storage_missing
    state, slug = preview["state"], preview["slug"]
    path = geo_path(state)
    try:
        data = json.loads(storage.read(BUCKET, path, fresh=True))
    except HTTPError as error:
        if not storage_missing(error):
            raise
        data = {"schema": 1, "state": state, "towns": {}}
    if data.get("schema") != 1 or data.get("state") != state or not isinstance(data.get("towns"), dict):
        raise ValueError("Invalid town SEO geographic shard")
    cities = data["towns"]
    previous = cities.get(slug)
    if len(preview["rows"]) >= MIN_ROWS and preview["point"]:
        cities[slug] = [preview["name"], *preview["point"]]
    else:
        cities.pop(slug, None)
    if previous != cities.get(slug):
        storage.write(BUCKET, path, encode(data), manifest=True)


def publish_preview(storage, manifest, status):
    from ingest import encode
    slug = manifest["market"]["slug"]
    if not SLUG.fullmatch(slug):
        raise ValueError("Invalid town SEO slug")
    # Read the public, versioned category objects after publication. A manifest
    # count alone cannot make a town eligible.
    preview = build_preview(manifest, lambda path: storage.read(
        BUCKET, f"v1/{slug}/{path}"))
    storage.write(BUCKET, preview_path(slug), encode(preview), manifest=True)
    update_geo_index(storage, preview)
    status[slug] = 1 if len(preview["rows"]) >= MIN_ROWS else 0


def update_after_publication(storage, manifest):
    status = read_sitemap(storage)
    old = status.copy()
    publish_preview(storage, manifest, status)
    if status != old:
        write_sitemap(storage, status)


def backfill_public_towns(storage, folders, limit=60):
    from ingest import storage_missing
    status = read_sitemap(storage)
    old = status.copy()
    # Preserve previously public towns; validate legacy snapshots in bounded
    # batches. Updated snapshots go through update_after_publication instead.
    for slug in sorted(folders - status.keys())[:limit]:
        try:
            manifest = json.loads(storage.read(BUCKET, f"v1/{slug}/manifest.json", fresh=True))
        except HTTPError as error:
            if not storage_missing(error):
                print(f"Town SEO manifest deferred for {slug}: HTTP {error.code}", flush=True)
            continue
        except (OSError, ValueError, TypeError) as error:
            print(f"Town SEO manifest deferred for {slug}: {type(error).__name__}", flush=True)
            continue
        if not isinstance(manifest, dict) or manifest.get("schema_version") != 1 or manifest.get("market", {}).get("slug") != slug:
            continue
        try:
            publish_preview(storage, manifest, status)
        except (ValueError, OSError, KeyError, TypeError) as error:
            print(f"Town SEO backfill deferred for {slug}: {type(error).__name__}", flush=True)
    if status != old:
        write_sitemap(storage, status)
