"""Prepare optional static town-page fields and reconcile the sitemap after verified uploads."""
import json
import os
import re
from datetime import datetime, timezone
from urllib.error import HTTPError

from ingest import encode, make_artifacts, request, storage_missing
from community_events import fetch_town_events
from markets import PILOT
from town_page import render_town_page

BUCKET = "directory-public"
INDEX_PATH = "v1/sitemap/manifest.json"
OBJECT_LIMIT = 100_000
SLUG = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$")
OSM_ID = re.compile(r"^(node|way|relation)-[0-9]{1,20}$")


def load_json(storage, path):
    try:
        return json.loads(storage.read(BUCKET, path, fresh=True))
    except HTTPError as error:
        if not storage_missing(error):
            raise
        return None


def manifest_path(slug):
    if not isinstance(slug, str) or len(slug) > 100 or not SLUG.fullmatch(slug):
        raise ValueError("Invalid town slug")
    return f"v1/{slug}/manifest.json"


def approved_claims(storage, slug):
    if not storage:
        return {}
    body = request(storage.base + "/rest/v1/rpc/directory_publisher_claimed_stores",
                   encode({"town_slug": slug}), {**storage.headers, "Content-Type": "application/json"},
                   timeout=12, attempts=1)
    data = json.loads(body)
    if not isinstance(data, dict) or not all(OSM_ID.fullmatch(k) and isinstance(v, str) for k, v in data.items()):
        raise ValueError("Invalid directory claim status response")
    return data


def select_local_venues(records, limit=8):
    """Pick real categorized places across categories, not invented dated events."""
    groups = {}
    for row in records:
        label = row.get("local_venue")
        if label and "things-to-do" in row.get("categories", []):
            groups.setdefault(label, []).append(row)
    venues = []
    seen = set()
    for i in range(max(map(len, groups.values()), default=0)):
        for label, rows in groups.items():
            if i >= len(rows):
                continue
            row = rows[i]
            identity = (row["name"].strip().casefold(), label)
            if identity in seen:
                continue
            seen.add(identity)
            venues.append({"name": row["name"], "kind": label, "address": row.get("address"),
                           "website": row.get("website"), "source_url": row.get("source_url")})
            if len(venues) >= limit:
                return venues
    return venues


def prepare_manifest(market, artifacts, manifest, records_bytes, storage):
    slug = market["slug"]
    try:
        claimed = approved_claims(storage, slug)
    except (OSError, ValueError, RuntimeError):
        # Never guess who owns a published listing. The regular directory can still advance.
        print(f"::warning::{slug}: static town page deferred; approved claim status unavailable", flush=True)
        return False
    records = json.loads(records_bytes)
    venues = select_local_venues(records)
    try:
        events = fetch_town_events(market, storage)
    except (OSError, ValueError, RuntimeError):
        print(f"::warning::{slug}: event feeds unavailable; static local places remain available", flush=True)
        events = None
    candidate = dict(manifest)
    candidate.pop("town_events", None)
    candidate["town_venues"] = venues
    page = {"expired_html": render_town_page(market, records, None, artifacts=artifacts, claimed=claimed, venues=venues)}
    candidate["town_page"] = page
    if events and events["events"]:
        events = {**events, "events": events["events"][:12]}
        while events["events"]:
            page["html"] = render_town_page(market, records, events, artifacts=artifacts, claimed=claimed, venues=venues)
            candidate["town_events"] = events
            if len(encode(candidate)) < OBJECT_LIMIT:
                break
            events["events"].pop()
        if not events["events"]:
            page.pop("html", None)
            candidate.pop("town_events", None)
    if len(encode(candidate)) >= OBJECT_LIMIT:
        print(f"::warning::{slug}: static town page exceeded its Storage limit", flush=True)
        return False
    manifest.clear()
    manifest.update(candidate)
    return True


def enrich_snapshot(snapshot, storage, output):
    market, artifacts, manifest, records_bytes, _ = snapshot
    if not prepare_manifest(market, artifacts, manifest, records_bytes, storage):
        return False
    (output / "public" / manifest_path(market["slug"])).write_bytes(encode(manifest))
    return True


def refresh_due_guides(storage, due, deadlines, *, now=None, limit=3):
    """Refresh a bounded rotation from stored OSM snapshots, without redownloading maps."""
    now = int(datetime.now(timezone.utc).timestamp()) if now is None else now
    candidates = sorted((timestamp, slug) for slug, timestamp in due.items() if timestamp <= now)
    for _, slug in candidates[:limit]:
        try:
            if slug in PILOT:
                due.pop(slug, None)
                continue
            current = load_json(storage, manifest_path(slug))
            if not current or not current.get("town_page"):
                due.pop(slug, None)
                continue
            market = current["market"]
            vintage, version = market.get("boundary_vintage"), current.get("version", "")
            if (market.get("slug") != slug or type(vintage) is not int
                    or not re.fullmatch(r"[a-f0-9]{24}", version)):
                raise ValueError("Invalid saved town version")
            records = storage.read("directory-source", f"osm/{vintage}/{slug}/{version}/normalized.json")
            artifacts, check, _ = make_artifacts(market, json.loads(records), current["fetched_at"])
            if check["version"] != version or not prepare_manifest(market, artifacts, current, records, storage):
                raise ValueError("Guide refresh could not validate")
            storage.write(BUCKET, manifest_path(slug), encode(current), manifest=True)
            expires = current.get("town_events", {}).get("expires_at")
            if expires:
                deadlines[slug] = expires
            else:
                deadlines.pop(slug, None)
            due[slug] = now + 12 * 3600
            print(f"Refreshed static guide: {slug}", flush=True)
        except (OSError, ValueError, RuntimeError):
            due[slug] = now + 2 * 3600
            print(f"::warning::{slug}: guide refresh will retry", flush=True)


def update_sitemap(storage, pending):
    if not pending:
        return
    index = load_json(storage, INDEX_PATH)
    if index is None:
        index = {"schema_version": 1, "towns": []}
    if index.get("schema_version") != 1 or not isinstance(index.get("towns"), list):
        raise ValueError("Invalid directory sitemap index")
    for slug in [*index["towns"], *pending]:
        manifest_path(slug)
    updated = sorted(set(index["towns"]) | set(pending))
    if updated != index["towns"]:
        body = encode({"schema_version": 1, "towns": updated})
        if len(body) >= OBJECT_LIMIT:
            raise ValueError("Directory sitemap index exceeded its Storage limit")
        storage.write(BUCKET, INDEX_PATH, body, manifest=True)
    pending.clear()


def expire_stored_events(storage, deadlines, now=None):
    now = now or datetime.now(timezone.utc)
    for slug, until in list(deadlines.items()):
        if datetime.fromisoformat(until) > now:
            continue
        try:
            current = load_json(storage, manifest_path(slug))
            if current and current.get("town_events", {}).get("expires_at") == until:
                current.pop("town_events", None)
                current.get("town_page", {}).pop("html", None)
                storage.write(BUCKET, manifest_path(slug), encode(current), manifest=True)
            del deadlines[slug]
        except (OSError, ValueError, RuntimeError):
            print(f"::warning::{slug}: expired event cleanup will retry on the next rollout", flush=True)


def publication_enabled():
    return os.environ.get("DIRECTORY_TOWN_PAGES_ENABLED") == "true"
