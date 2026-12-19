"""Publish-only IndexNow notifications for genuinely changed directory URLs.

Uses the existing serialized rollout checkpoint. No runtime calls, retroactive
submission, credentials in logs, or new database tables.
"""
import json
import os
import re
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from business_seo import build_business_index
from town_seo import build_preview, MIN_ROWS, SLUG

HOST = "beezio.co"
ORIGIN = "https://" + HOST
ENDPOINT = "https://api.indexnow.org/indexnow"
CHECKPOINT = "rollout/v1/checkpoint.json"
BUCKET = "directory-source"
PENDING = "indexnow_pending_urls"
MAX_BATCH = 10000
KEY = re.compile(r"[A-Za-z0-9-]{8,128}")
BUSINESS_ID = re.compile(r"(?:node|way|relation)-[1-9][0-9]{0,20}")
CATEGORIES = {"restaurants", "automotive", "services", "things-to-do", "vehicles", "retail", "real-estate", "lodging"}
CANONICAL = re.compile(r"https://beezio[.]co/directory/[a-z]{2}/[a-z0-9]+(?:-[a-z0-9]+)*(?:/(?:node|way|relation)-[1-9][0-9]{0,20})?")


def configured_key():
    value = os.environ.get("INDEXNOW_KEY", "").strip()
    return value if os.environ.get("INDEXNOW_ENABLED") == "true" and KEY.fullmatch(value) else None


def town_url(slug):
    if not isinstance(slug, str) or len(slug) > 100 or not SLUG.fullmatch(slug):
        raise ValueError("Invalid canonical town")
    return f"{ORIGIN}/directory/{slug[-2:]}/{slug[:-3]}"


def canonical_snapshot(manifest, read_page):
    """Use actual public card contents (not version/fetched timestamp or page placement)."""
    if manifest is None:
        return False, None, {}
    cache = {}
    def read(path):
        if path not in cache:
            cache[path] = read_page(path)
        return cache[path]
    index = build_business_index(manifest, read)
    preview = build_preview(manifest, read)
    # The listing URLs and eligibility mirror public-business-sitemap.ts.
    if len(index["listings"]) > 50000:
        raise ValueError("Business index exceeds sitemap capacity")
    cards = {}
    categories_by_id = {}
    for category, group in sorted(manifest["categories"].items()):
        if category not in CATEGORIES:
            continue
        for path in group["pages"]:
            for row in json.loads(read(path)):
                if not isinstance(row, dict):
                    continue
                source = row.get("id")
                if not isinstance(source, str) or not BUSINESS_ID.fullmatch(source):
                    continue
                # The public normalized cards already omit fetched_at, source
                # versions and other importer-only data.
                card = {k: row.get(k) for k in ("id", "name", "address", "website", "phone", "lat", "lon", "source_url")}
                categories_by_id.setdefault(source, set()).add(category)
                selected = index["listings"].get(source)
                if selected and selected[0] == category:
                    cards.setdefault(source, card)
    business = {
        source: (category, cards[source])
        for source, (category, _page, eligible) in index["listings"].items()
        if eligible is True and category in CATEGORIES and BUSINESS_ID.fullmatch(source) and source in cards
    }
    town_data = (preview["name"], preview["state"], preview.get("point"),
                 sorted((source, tuple(sorted(categories_by_id[source])), card) for source, card in cards.items()))
    return len(preview["rows"]) >= MIN_ROWS, town_data, business


def changed_urls(previous, manifest, read_old, read_new, *, town_ready, business_ready):
    base = town_url(manifest["market"]["slug"])
    old_ready, old_town, old_business = canonical_snapshot(previous, read_old)
    new_ready, new_town, new_business = canonical_snapshot(manifest, read_new)
    urls = set()
    if town_ready and (old_ready or new_ready) and (old_ready != new_ready or old_town != new_town):
        urls.add(base)
    if business_ready:
        urls.update(f"{base}/{source}" for source in old_business.keys() | new_business.keys()
                    if old_business.get(source) != new_business.get(source))
    return sorted(urls)


def read_checkpoint(storage, *, optional=False):
    from ingest import storage_missing
    try:
        doc = json.loads(storage.read(BUCKET, CHECKPOINT, fresh=True))
    except HTTPError as error:
        if not optional or not storage_missing(error):
            raise
        from markets import VINTAGE
        return {"schema": 3, "vintage": VINTAGE, "runs": 0, "markets": {}}
    if not isinstance(doc, dict) or doc.get("schema") not in {1, 2, 3} or not isinstance(doc.get("markets"), dict):
        raise ValueError("Invalid rollout checkpoint")
    pending_urls(doc)
    return doc


def pending_urls(checkpoint):
    values = checkpoint.get(PENDING, [])
    if not isinstance(values, list) or any(not isinstance(url, str) or not CANONICAL.fullmatch(url) for url in values):
        raise ValueError("Invalid IndexNow queue")
    return values


def write_checkpoint(storage, doc):
    from ingest import encode
    storage.write(BUCKET, CHECKPOINT, encode(doc), manifest=True)


def queue_publication(storage, previous, manifest, artifacts, *, town_ready, business_ready, pending=None):
    if not configured_key() or not (town_ready or business_ready):
        return
    slug = manifest["market"]["slug"]
    try:
        urls = changed_urls(previous, manifest,
                            lambda path: storage.read("directory-public", f"v1/{slug}/{path}"),
                            artifacts.__getitem__, town_ready=town_ready, business_ready=business_ready)
        if not urls:
            return
        if pending is not None:
            # Scheduled rollout already owns and writes this in-memory
            # checkpoint after each market. Do not add Storage reads/writes.
            existing = pending_urls({PENDING: pending})
            pending[:] = sorted(set(existing) | set(urls))
        else:
            # Manual pilot publication runs under the same workflow lock.
            doc = read_checkpoint(storage, optional=True)
            existing = pending_urls(doc)
            updated = sorted(set(existing) | set(urls))
            if updated != existing:
                doc[PENDING] = updated
                write_checkpoint(storage, doc)
        print(f"IndexNow {slug}: {len(urls)} changed canonical URLs queued", flush=True)
    except (ValueError, OSError, KeyError, TypeError) as error:
        print(f"::warning::IndexNow {slug} deferred ({type(error).__name__}); public directory unchanged", flush=True)


def flush_pending(storage):
    key = configured_key()
    if not key:
        return 0
    try:
        doc = read_checkpoint(storage, optional=True)
        pending = pending_urls(doc)
        if not pending:
            return 0
        key_url = f"{ORIGIN}/{key}.txt"
        # Do not contact IndexNow before the production ownership file is
        # actually available, exact, and on the approved canonical origin.
        with urlopen(Request(key_url, headers={"User-Agent": "Beezio-Directory-Publisher"}), timeout=15) as response:
            if response.status != 200 or response.geturl() != key_url or response.read(129).decode("utf-8") != key:
                raise ValueError("IndexNow ownership key not published")
        batch = pending[:MAX_BATCH]
        payload = json.dumps({"host": HOST, "key": key, "keyLocation": key_url, "urlList": batch}, separators=(",", ":")).encode()
        with urlopen(Request(ENDPOINT, data=payload, headers={"Content-Type": "application/json; charset=utf-8",
                     "User-Agent": "Beezio-Directory-Publisher"}, method="POST"), timeout=30) as response:
            if response.status not in (200, 202) or response.geturl() != ENDPOINT:
                raise ValueError("IndexNow did not accept notification")
        doc[PENDING] = pending[len(batch):]
        write_checkpoint(storage, doc)
        print(f"IndexNow accepted {len(batch)} changed URLs; {len(doc[PENDING])} pending. Acceptance is not indexing.", flush=True)
        return len(batch)
    except (ValueError, OSError, KeyError, TypeError, UnicodeError) as error:
        # Respect rate limits and validation failures. Leave the queue for a
        # later scheduled publication; no rapid retries or fallback host.
        print(f"::warning::IndexNow submission deferred ({type(error).__name__}); existing queue kept", flush=True)
        return 0
