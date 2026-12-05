"""Build-only static snapshot of current, paid, exact-town offers and claim links."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
import re
from urllib.error import HTTPError
from urllib.parse import urlsplit

from ingest import encode, request, storage_missing

BUCKET = "directory-public"
OBJECT_LIMIT = 100_000
MARKET = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}")
UUID = re.compile(r"[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}")
OSM_ID = re.compile(r"(?:node|way|relation)-[0-9]{1,20}")
STORE_PATH = re.compile(r"/store/[a-z0-9][a-z0-9-]{0,99}")
KINDS = ("products", "deals", "vehicles", "properties")
TTL = timedelta(hours=4)


def rpc(storage, name, arguments):
    # This token belongs to the existing limited publisher, not a service-role key.
    return json.loads(request(f"{storage.base}/rest/v1/rpc/{name}", encode(arguments),
                              {**storage.headers, "Content-Type": "application/json"}, attempts=1, timeout=8))


def valid_market(slug):
    return isinstance(slug, str) and len(slug) <= 100 and bool(MARKET.fullmatch(slug))


def public_url(value):
    if not isinstance(value, str) or len(value) > 1000 or re.search(r"[\s\\\x00-\x1f]", value):
        return None
    try:
        parts = urlsplit(value)
        if parts.scheme == "https" and parts.hostname and not parts.username and not parts.password:
            return value
    except ValueError:
        pass
    return None


def sanitized_card(row, kind, now):
    if not isinstance(row, dict):
        return None
    key, title = row.get("id"), row.get("title")
    if not isinstance(key, str) or not UUID.fullmatch(key) or not isinstance(title, str) or not title.strip():
        return None
    result = {"id": key.lower(), "title": title.strip()[:160]}
    image = public_url(row.get("image_url"))
    if image:
        result["image_url"] = image
    if kind != "products":
        try:
            ends = datetime.fromisoformat(row["expires_at"])
            if ends.tzinfo is None or ends <= now:
                return None
            result["expires_at"] = ends.astimezone(timezone.utc).isoformat(timespec="seconds")
        except (KeyError, TypeError, ValueError):
            return None
    cents = row.get("price_cents")
    if kind in {"vehicles", "properties"} and type(cents) is int and 0 < cents < 100_000_000_000:
        result["price_cents"] = cents
    return result


def attach_spotlight(storage, market, manifest, *, now=None):
    slug = market.get("slug")
    if not valid_market(slug) or slug != manifest.get("market", {}).get("slug"):
        raise ValueError("Invalid canonical spotlight market")
    data = rpc(storage, "directory_publisher_town_spotlight",
               {"p_market": slug, "p_city": market["name"], "p_state": market["state"]})
    if not isinstance(data, dict) or any(not isinstance(data.get(key), list) for key in (*KINDS, "claims")):
        raise ValueError("Invalid build-only spotlight response")
    now = now or datetime.now(timezone.utc)
    spotlight = {"schema": 1, "market": slug, "expires_at": (now + TTL).isoformat(timespec="seconds")}
    for kind in KINDS:
        rows = (sanitized_card(row, kind, now) for row in data[kind])
        spotlight[kind] = [card for card in rows if card is not None][:3]
    claims = {}
    for row in data["claims"]:
        if not isinstance(row, dict):
            continue
        key, path = row.get("source_id"), row.get("path")
        if isinstance(key, str) and OSM_ID.fullmatch(key):
            claims[key] = path if isinstance(path, str) and STORE_PATH.fullmatch(path) else None
    spotlight["claims"] = claims
    candidate = deepcopy(manifest)
    candidate["powerhouse_spotlight"] = spotlight
    # Never jeopardize the base OSM manifest: trim reviewable Store link overlays first.
    while len(encode(candidate)) > OBJECT_LIMIT and claims:
        claims.pop(next(reversed(claims)))
    if len(encode(candidate)) > OBJECT_LIMIT:
        raise ValueError("Town spotlight exceeds Storage object limit")
    manifest["powerhouse_spotlight"] = spotlight


def refresh_spotlights(storage, after, exclude=()):
    """Refresh claimed towns from existing Storage using a bounded, resumable rotation."""
    markets = rpc(storage, "directory_publisher_spotlight_markets", {"p_after": after})
    if not isinstance(markets, list) or len(markets) > 12 or any(not valid_market(slug) for slug in markets):
        raise ValueError("Invalid spotlight refresh queue")
    for slug in markets:
        if slug in exclude:
            continue
        path = f"v1/{slug}/manifest.json"
        try:
            try:
                manifest = json.loads(storage.read(BUCKET, path, fresh=True))
            except HTTPError as error:
                if not storage_missing(error):
                    raise
                continue
            if manifest.get("schema_version") != 1 or manifest.get("listing_count", 0) < 1:
                continue
            attach_spotlight(storage, manifest["market"], manifest)
            storage.write(BUCKET, path, encode(manifest), manifest=True)
            print(f"Refreshed verified town spotlight: {slug}", flush=True)
        except (KeyError, OSError, ValueError, RuntimeError):
            print(f"::warning::{slug}: paid spotlight refresh deferred; previous cards expire automatically", flush=True)
    return markets[-1] if len(markets) == 12 else ""
