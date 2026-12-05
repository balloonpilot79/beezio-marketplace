"""Prepare optional static town-page fields and reconcile the sitemap after verified uploads."""
import json
import os
import re
from datetime import datetime, timezone
from urllib.error import HTTPError

from ingest import encode, request, storage_missing
from ticketmaster_events import TicketmasterError, fetch_town_events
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


def enrich_snapshot(snapshot, storage, output, *, api_key="", events_allowed=False):
    market, artifacts, manifest, records_bytes, _ = snapshot
    slug = market["slug"]
    try:
        claimed = approved_claims(storage, slug)
    except (OSError, ValueError, RuntimeError):
        # Never guess who owns a published listing. The regular directory can still advance.
        print(f"::warning::{slug}: static town page deferred; approved claim status unavailable", flush=True)
        return False
    records = json.loads(records_bytes)
    events = None
    if events_allowed and api_key:
        try:
            events = fetch_town_events(market, api_key)
        except TicketmasterError:
            print(f"::warning::{slug}: Ticketmaster event fetch failed; directory publication continues", flush=True)
    expired_html = render_town_page(market, records, None, artifacts=artifacts, claimed=claimed)
    page = {"expired_html": expired_html}
    if events and events["events"]:
        # Cap the initial page size; preserve the site's Storage limits. The HTML and JSON
        # contain the same event selection so search markup never describes hidden cards.
        events["events"] = events["events"][:12]
        while events["events"]:
            page["html"] = render_town_page(market, records, events, artifacts=artifacts, claimed=claimed)
            if len(encode({**manifest, "town_page": page, "town_events": events})) < OBJECT_LIMIT:
                break
            events["events"].pop()
        if events["events"]:
            manifest["town_events"] = events
        else:
            page.pop("html", None)
    manifest["town_page"] = page
    encoded = encode(manifest)
    if len(encoded) >= OBJECT_LIMIT:
        manifest.pop("town_page", None)
        manifest.pop("town_events", None)
        print(f"::warning::{slug}: static town page exceeded its Storage limit", flush=True)
        return False
    (output / "public" / manifest_path(slug)).write_bytes(encoded)
    return True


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


def publication_flags():
    configured = os.environ.get("DIRECTORY_TOWN_PAGES_ENABLED") == "true"
    key = os.environ.get("TICKETMASTER_API_KEY", "").strip()
    events_allowed = os.environ.get("DIRECTORY_TICKETMASTER_APPROVED") == "true"
    if configured and (not key or not events_allowed):
        print("::notice::Ticketmaster disabled: set an approved key and enable the feed; town pages continue without it.", flush=True)
    return configured, key, events_allowed
