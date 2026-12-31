"""Fetch an approved market externally, build static packs, and optionally publish."""

import argparse
import hashlib
import json
import os
import random
import re
import sys
import time
from email.utils import parsedate_to_datetime
from http.client import IncompleteRead, RemoteDisconnected
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from shapely.geometry import Point
from shapely.prepared import prep

from markets import FIRST_PULL, PILOT, VINTAGE, load_national_places, load_market

LICENSE = "https://www.openstreetmap.org/copyright"
OVERPASS = "https://overpass.private.coffee/api/interpreter"
OVERPASS_FALLBACK = "https://overpass-api.de/api/interpreter"
LODGING_TAGS = {
    "tourism": ("hotel", "motel", "inn", "lodging", "guest_house", "hostel", "apartment", "chalet", "resort"),
    "amenity": ("hotel", "motel", "inn", "lodging", "love_hotel"),
}
CATEGORIES = {
    "amenity": {
        "restaurants": ("restaurant", "cafe", "fast_food", "ice_cream", "pub", "bar", "biergarten", "food_court"),
        "automotive": ("fuel", "car_wash", "car_rental"),
        "services": ("bank", "veterinary", "dentist", "clinic", "pharmacy"),
        "things-to-do": ("cinema", "theatre", "arts_centre", "bowling_alley", *LODGING_TAGS["amenity"]),
    },
    "shop": {
        "vehicles": ("car", "motorcycle"),
        "automotive": ("car_repair", "tyres", "car_parts"),
        "services": ("hairdresser", "beauty", "laundry", "dry_cleaning", "tattoo"),
        "retail": ("bakery", "supermarket", "convenience", "clothes", "hardware", "furniture",
                   "florist", "gift", "books", "jewelry", "outdoor", "mall", "department_store",
                   "pet", "sports", "bicycle", "electronics", "butcher", "greengrocer", "shoes",
                   "second_hand", "variety_store", "general", "garden_centre"),
    },
    "office": {
        "real-estate": ("estate_agent",),
        "services": ("accountant", "insurance", "lawyer", "tax_advisor", "travel_agent", "architect"),
    },
    "craft": {"services": ("electrician", "plumber", "painter", "carpenter", "gardener", "roofer", "locksmith")},
    "tourism": {"things-to-do": ("museum", "gallery", "zoo", "aquarium", "theme_park", *LODGING_TAGS["tourism"])},
    "leisure": {"things-to-do": ("golf_course", "miniature_golf", "fitness_centre", "escape_game", "water_park")},
}
OVERPASS_QUERY_TIMEOUT = 120
OVERPASS_HTTP_TIMEOUT = 150
OVERPASS_BATCH_SIZE = 8
OVERPASS_ATTEMPTS = 3
TRANSIENT_HTTP_CODES = {408, 429, 500, 502, 503, 504}
STORAGE_SETTINGS = (
    "DIRECTORY_SUPABASE_URL", "DIRECTORY_SUPABASE_ANON_KEY",
    "DIRECTORY_PUBLISHER_EMAIL", "DIRECTORY_PUBLISHER_PASSWORD",
)
PAGE_BYTES = 40_000
PAGE_ROWS = 50


def request(url, data=None, headers=None, method=None, *, attempts=3, timeout=85):
    request_headers = {"User-Agent": "BeezioDirectory/1.0 (+https://beezio.co)", **(headers or {})}
    for attempt in range(attempts):
        try:
            with urlopen(Request(url, data, request_headers, method=method), timeout=timeout) as response:
                payload = response.read(25_000_001)
                if len(payload) > 25_000_000:
                    raise ValueError("External directory response is too large")
                return payload
        except HTTPError as error:
            if error.code not in TRANSIENT_HTTP_CODES or attempt == attempts - 1:
                raise
            retry_after = error.headers.get("Retry-After", "")
            if retry_after.isdigit() and int(retry_after) > 60:
                raise
            wait = int(retry_after) if retry_after.isdigit() else 5 * 2**attempt
        except (TimeoutError, URLError):
            if attempt == attempts - 1:
                raise
            wait = 5 * 2**attempt
        time.sleep(wait + random.uniform(0, 2))


def overpass_queries(boundary):
    west, south, east, north = boundary.bounds
    bbox = f"{south:.6f},{west:.6f},{north:.6f},{east:.6f}"
    categories = defaultdict(list)
    for tag, groups in CATEGORIES.items():
        for category, values in groups.items():
            categories[category].extend((tag, value) for value in values)
    for category, filters in categories.items():
        for offset in range(0, len(filters), OVERPASS_BATCH_SIZE):
            grouped = defaultdict(list)
            for tag, value in filters[offset:offset + OVERPASS_BATCH_SIZE]:
                grouped[tag].append(value)
            clauses = [
                f'nwr["name"]["{tag}"~"^({"|".join(values)})$"]({bbox});'
                for tag, values in grouped.items()
            ]
            yield (
                f"{category} #{1 + offset // OVERPASS_BATCH_SIZE}",
                f"[out:json][timeout:{OVERPASS_QUERY_TIMEOUT}];(" + "".join(clauses) + ");out meta center;",
            )


def overpass_retry_after(value):
    if value.isdigit():
        return int(value)
    if value:
        try:
            return max(0, (parsedate_to_datetime(value) - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError):
            pass
    return 0


def fetch_overpass_batch(endpoint, label, query, fallback=None, *, attempts=OVERPASS_ATTEMPTS):
    data = urlencode({"data": query}).encode()
    for attempt in range(1, attempts + 1):
        delay = 5 * 2**(attempt - 1)
        body = b""
        try:
            body = request(endpoint, data, {"Accept": "application/json"}, attempts=1, timeout=OVERPASS_HTTP_TIMEOUT)
            payload = json.loads(body)
            if isinstance(payload, dict) and not payload.get("remark") and isinstance(payload.get("elements"), list):
                if all(isinstance(element, dict) and element.get("type") in {"node", "way", "relation"}
                       and type(element.get("id")) is int for element in payload["elements"]):
                    return payload["elements"]
            reason = "incomplete Overpass JSON"
        except (json.JSONDecodeError, UnicodeDecodeError):
            reason = ("Overpass backend reported a runtime error" if b"runtime error" in body[:16384].lower()
                      else "invalid or truncated Overpass response")
        except IncompleteRead:
            reason = "truncated Overpass response"
        except HTTPError as error:
            reason = f"HTTP {error.code}"
            if error.code not in TRANSIENT_HTTP_CODES:
                raise ValueError(f"Overpass batch {label} failed with {reason}") from None
            delay = max(delay, overpass_retry_after(error.headers.get("Retry-After", "")))
            if delay > 120:
                raise ValueError(f"Overpass batch {label} deferred by the provider ({reason})") from None
        except (TimeoutError, URLError, RemoteDisconnected):
            reason = "Overpass network error or timeout"
        if attempt == attempts:
            raise ValueError(f"Overpass batch {label} failed after {attempt} attempts: {reason}")
        if fallback and reason in {"Overpass backend reported a runtime error", "incomplete Overpass JSON",
                                   "invalid or truncated Overpass response", "truncated Overpass response"}:
            endpoint, fallback = fallback, None
        print(f"Retrying Overpass batch {label} ({attempt}/{attempts}): {reason}", file=sys.stderr, flush=True)
        time.sleep(delay + random.uniform(0, 2))


def fetch_overpass(boundary, market_slug, *, bounded=False):
    if os.environ.get("NETLIFY") or os.environ.get("CONTEXT") in {"production", "deploy-preview", "branch-deploy"}:
        raise RuntimeError("Overpass must run on an external ingestion runner")
    configured = os.environ.get("DIRECTORY_OVERPASS_URL")
    endpoint = configured or OVERPASS
    fallback = None if configured or bounded else OVERPASS_FALLBACK
    if urlsplit(endpoint).scheme != "https":
        raise ValueError("Overpass requires an HTTPS endpoint")
    elements = {}
    for index, (category, query) in enumerate(overpass_queries(boundary)):
        if index:
            time.sleep(1)
        label = f"{market_slug} / {category}"
        batch = (fetch_overpass_batch(endpoint, label, query, fallback, attempts=1)
                 if bounded else fetch_overpass_batch(endpoint, label, query, fallback))
        print(f"Overpass batch {label}: {len(batch)} results", flush=True)
        for element in batch:
            key = (element["type"], element["id"])
            previous = elements.get(key)
            if previous is None or element.get("version", 0) >= previous.get("version", 0):
                elements[key] = element
    return {"elements": list(elements.values())}


def text_tag(tags, key, maximum=160):
    value = tags.get(key)
    return " ".join(value.split())[:maximum] if isinstance(value, str) else ""


def website_tag(tags):
    value = text_tag(tags, "contact:website", 300) or text_tag(tags, "website", 300)
    try:
        url = urlsplit(value)
        if url.scheme in {"https", "http"} and url.hostname and not (url.username or url.password):
            return value
    except ValueError:
        pass
    return None


def normalize(payload, market, boundary, fetched_at):
    if payload.get("remark") or not isinstance(payload.get("elements"), list):
        raise ValueError("Overpass returned an incomplete response")
    contained = prep(boundary)
    records = {}
    for element in payload["elements"]:
        kind, osm_id = element.get("type"), element.get("id")
        if kind not in {"node", "way", "relation"} or type(osm_id) is not int or osm_id <= 0:
            continue
        tags = element.get("tags", {})
        name = text_tag(tags, "name")
        lodging = any(tags.get(tag) in values for tag, values in LODGING_TAGS.items())
        categories = list(dict.fromkeys(
            category for tag, groups in CATEGORIES.items()
            for category, values in groups.items()
            if tags.get(tag) in values and not (lodging and category == "restaurants")
        ))
        center = element if kind == "node" else element.get("center", {})
        lat, lon = center.get("lat"), center.get("lon")
        if (not name or not categories or type(lat) not in {float, int} or type(lon) not in {float, int}
                or not (-90 <= lat <= 90 and -180 <= lon <= 180) or not contained.covers(Point(lon, lat))):
            continue
        if tags.get("access") in {"no", "private"} or any(tags.get(key) == "yes" for key in (
                "disused", "abandoned", "demolished", "closed", "vacant")):
            continue
        street = text_tag(tags, "addr:street")
        number = text_tag(tags, "addr:housenumber", 30)
        phone = text_tag(tags, "contact:phone", 40) or text_tag(tags, "phone", 40)
        source_key = f"{kind}-{osm_id}"
        records[source_key] = {
            "id": source_key,
            "name": name,
            "categories": categories,
            "address": {
                "line1": f"{number} {street}".strip() if street else None,
                "city": market["name"],
                "region": market["state"],
                "postal_code": text_tag(tags, "addr:postcode", 12) or None,
            },
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "phone": phone if re.fullmatch(r"[+0-9(). xX-]{7,40}", phone) else None,
            "website": website_tag(tags),
            "source_url": f"https://www.openstreetmap.org/{kind}/{osm_id}",
            "osm_type": kind,
            "osm_id": osm_id,
            "osm_version": element.get("version"),
            "fetched_at": fetched_at,
            "market_id": market["id"],
            "source": "OpenStreetMap",
            "license": LICENSE,
            "schema_version": 1,
        }
    return sorted(records.values(), key=lambda row: (row["name"].casefold(), row["id"]))


def encode(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def savings_brands(records):
    """Small, positive-only hints from businesses already in the town snapshot."""
    aliases = {
        "caseys": ("caseys", "caseys general store"), "pilot": ("pilot travel center", "pilot flying j", "flying j", "pilot"),
        "loves": ("loves", "loves travel stop", "loves travel stops", "loves country store"),
        "amc": ("amc theatres", "amc theater", "amc classic", "amc dine in", "amc"),
        "cinemark": ("cinemark",), "regal": ("regal cinemas", "regal cinema", "regal",),
        "target": ("target", "super target"), "dominos": ("dominos", "dominos pizza"),
        "mcdonalds": ("mcdonalds",), "subway": ("subway",), "burger king": ("burger king",),
        "taco bell": ("taco bell",), "arbys": ("arbys",), "popeyes": ("popeyes", "popeyes louisiana kitchen"),
        "panda express": ("panda express",), "taco johns": ("taco johns",),
        "texas roadhouse": ("texas roadhouse",), "applebees": ("applebees", "applebees grill and bar"),
        "chilis": ("chilis", "chilis grill and bar"), "olive garden": ("olive garden",),
        "wendys": ("wendys",), "buffalo wild wings": ("buffalo wild wings",),
        "pancheros": ("pancheros", "pancheros mexican grill"), "shell": ("shell",),
        "hy vee": ("hy vee", "hyvee"),
        'chick fil a':('chick fil a',), 'chipotle':('chipotle', 'chipotle mexican grill'), 'cracker barrel':('cracker barrel', 'cracker barrel old country store'), 'dairy queen':('dairy queen', 'dairy queen grill and chill'), 'dennys':('dennys',), 'dunkin':('dunkin', 'dunkin donuts'), 'fazolis':('fazolis',), 'hardees':('hardees',), 'ihop':('ihop', 'international house of pancakes'), 'jack in the box':('jack in the box',), 'jersey mikes':('jersey mikes', 'jersey mikes subs'), 'jimmy johns':('jimmy johns',), 'kfc':('kfc', 'kentucky fried chicken'), 'little caesars':('little caesars', 'little caesars pizza'), 'outback steakhouse':('outback steakhouse',), 'panera bread':('panera bread',), 'papa johns':('papa johns', 'papa johns pizza'), 'pizza hut':('pizza hut',), 'red lobster':('red lobster',), 'wingstop':('wingstop',),
    }
    found = set()
    for row in records:
        value = re.sub(r"[^a-z0-9 ]+", " ", row.get("name", "").casefold().replace("’", "").replace("'", ""))
        value = " ".join(value.split())
        for key, names in aliases.items():
            if value in names:
                found.add(key)
    return sorted(found)


def make_artifacts(market, records, fetched_at):
    if not records:
        raise ValueError("Empty market cannot replace a healthy directory")
    source = encode(records)
    version = hashlib.sha256(source).hexdigest()[:24]
    groups = defaultdict(list)
    for row in records:
        card = {key: row[key] for key in ("id", "name", "address", "website", "phone", "lat", "lon", "source_url")}
        for category in row["categories"]:
            groups[category].append(card)
    artifacts = {}
    categories = {}
    for category, cards in sorted(groups.items()):
        paths = []
        page = []
        for card in cards:
            if page and (len(page) >= PAGE_ROWS or len(encode([*page, card])) > PAGE_BYTES):
                paths.append(f"{version}/{category}/{len(paths) + 1}.json")
                artifacts[paths[-1]] = encode(page)
                page = []
            page.append(card)
        paths.append(f"{version}/{category}/{len(paths) + 1}.json")
        artifacts[paths[-1]] = encode(page)
        categories[category] = {"pages": paths, "count": len(cards)}
    # Include a small preview from exact rows on the first published category page.
    # This adds no browser storage reads for new/refreshed directory snapshots.
    highlights = []
    for category in ("retail", "restaurants"):
        first_path = f"{version}/{category}/1.json"
        if first_path not in artifacts:
            continue
        for card in json.loads(artifacts[first_path])[:12]:
            highlights.append({key: card[key] for key in ("id", "name", "address", "phone")} |
                              {"category": category, "page": 1})
    manifest = {
        "schema_version": 1,
        "version": version,
        "market": market,
        "homepage_highlights": {"schema": 1, "market": market["slug"], "version": version, "rows": highlights},
        "listing_count": len(records),
        "fetched_at": fetched_at,
        "attribution": "© OpenStreetMap contributors",
        "license_url": LICENSE,
        "categories": categories,
        "savings_brands": savings_brands(records),
    }
    return artifacts, manifest, source


class DirectoryStorage:
    def __init__(self):
        self.base = os.environ["DIRECTORY_SUPABASE_URL"].rstrip("/")
        self.key = os.environ["DIRECTORY_SUPABASE_ANON_KEY"]
        credentials = encode({
            "email": os.environ["DIRECTORY_PUBLISHER_EMAIL"],
            "password": os.environ["DIRECTORY_PUBLISHER_PASSWORD"],
        })
        result = request(
            self.base + "/auth/v1/token?grant_type=password", credentials,
            {"apikey": self.key, "Content-Type": "application/json"}, attempts=1,
        )
        self.headers = {"apikey": self.key, "Authorization": "Bearer " + json.loads(result)["access_token"]}

    def url(self, bucket, path):
        return f"{self.base}/storage/v1/object/{bucket}/{path}"

    def read(self, bucket, path, *, fresh=False):
        url = self.url(bucket, path)
        if fresh:
            url += f"?cacheNonce={time.time_ns()}"
        return request(url, headers=self.headers)

    def write(self, bucket, path, data, *, manifest=False):
        headers = {
            **self.headers,
            "Content-Type": "application/json",
            "Cache-Control": "max-age=60" if manifest else "max-age=31536000",
        }
        if manifest:
            headers["x-upsert"] = "true"
        try:
            request(self.url(bucket, path), data, headers)
        except HTTPError as error:
            if manifest or error.code not in {400, 409}:
                raise
            # Retry after a prior upload succeeded but its response was lost.
            if self.read(bucket, path) != data:
                raise ValueError(f"Existing immutable object differs: {path}") from error
        if self.read(bucket, path, fresh=manifest) != data:
            raise ValueError(f"Storage verification failed: {path}")


def storage_missing(error):
    if error.code == 404:
        return True
    if error.code == 400:
        try:
            return str(json.loads(error.read()).get("statusCode")) == "404"
        except (ValueError, AttributeError):
            pass
    return False


def publish(market, artifacts, manifest, source, raw, storage=None, indexnow_pending=None):
    storage = storage or DirectoryStorage()
    root = f"v1/{market['slug']}"
    manifest_path = f"{root}/manifest.json"
    try:
        previous = json.loads(storage.read("directory-public", manifest_path, fresh=True))
    except HTTPError as error:
        if not storage_missing(error):
            raise
        previous = None
    if previous:
        if previous.get("market", {}).get("geoid") != market["geoid"]:
            raise ValueError("Market slug conflicts with an existing municipality")
        if previous["fetched_at"] > manifest["fetched_at"]:
            raise ValueError("A newer market manifest is already live")
        if manifest["listing_count"] < 0.7 * previous["listing_count"]:
            raise ValueError("Listing count fell by more than 30%; prior manifest kept")
    private_root = f"osm/{market.get('boundary_vintage', VINTAGE)}/{market['slug']}/{manifest['version']}"
    storage.write("directory-source", f"{private_root}/normalized.json", source)
    if raw is not None:
        storage.write("directory-source", f"{private_root}/raw.json", raw)
    for path, body in artifacts.items():
        storage.write("directory-public", f"{root}/{path}", body)
    # Keep the lookup version-bound. Stable IDs resolve to the same current
    # public record even if category or page changes during a new ingest.
    from business_seo import build_business_index, business_objects, record_ready_market
    business_index = None
    try:
        index = build_business_index(manifest, artifacts.__getitem__)
        for path, body in business_objects(index, encode).items():
            storage.write("directory-public", f"{root}/{manifest['version']}/{path}", body)
        business_index = index
    except (ValueError, OSError, KeyError, TypeError) as error:
        print(f"Business SEO deferred for {market['slug']}: {type(error).__name__}", flush=True)
    # The external publisher workflow serializes all writes to this pointer.
    storage.write("directory-public", manifest_path, encode(manifest), manifest=True)
    business_ready = False
    if business_index is not None:
        try:
            record_ready_market(storage, business_index)
            business_ready = True
        except (ValueError, OSError, KeyError, TypeError) as error:
            print(f"Business sitemap deferred for {market['slug']}: {type(error).__name__}", flush=True)
    from town_seo import update_after_publication
    town_ready = False
    try:
        update_after_publication(storage, manifest)
        town_ready = True
    except (ValueError, OSError, KeyError, TypeError) as error:
        # Search publication cannot stall/decrement the 3-town directory batch.
        # Missing SEO metadata is retried by the independent Site Index job.
        print(f"Town SEO deferred for {market['slug']}: {type(error).__name__}", flush=True)
    from indexnow import queue_publication
    queue_publication(storage, previous, manifest, artifacts,
                      town_ready=town_ready, business_ready=business_ready, pending=indexnow_pending)


def build_snapshot(market_slug, output, extracted=None, place=None):
    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if extracted is None:
        market, boundary = place or load_market(market_slug, request)
        payload = fetch_overpass(boundary, market_slug)
    else:
        market, boundary, payload = extracted
    records = normalize(payload, market, boundary, fetched_at)
    artifacts, manifest, source = make_artifacts(market, records, fetched_at)
    if "source_extract" in payload:
        manifest["source_extract"] = payload["source_extract"]
    public = output / "public" / "v1" / market_slug
    for path, data in artifacts.items():
        destination = public / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    (public / "manifest.json").write_bytes(encode(manifest))
    print(f"{market_slug}: {len(records)} listings across {len(manifest['categories'])} categories", flush=True)
    return market, artifacts, manifest, source, encode(payload)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--market", choices=("pilot", *PILOT))
    parser.add_argument("--registry", action="store_true", help="Generate the national place eligibility file (including Hawaii CDPs)")
    parser.add_argument("--extract-dir", type=Path, help="Read local Iowa or Florida OSM PBF files instead of Overpass")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    if args.registry:
        if args.market or args.publish or args.extract_dir:
            parser.error("--registry is a local eligibility export")
        include_hawaii = os.environ.get("DIRECTORY_HAWAII_CDP_ENABLED") == "true"
        places = load_national_places(request, include_hawaii=include_hawaii)
        if not places:
            raise ValueError("National eligibility export is empty")
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "incorporated-places.json").write_bytes(
            encode({"vintage": VINTAGE, **({"hawaii_population_vintage": 2020} if include_hawaii else {}), "places": [{"geoid": key, **row} for key, row in sorted(places.items())]})
        )
        print(f"Wrote {len(places)} eligible places" + (" (Hawaii CDPs use Census 2020 counts)" if include_hawaii else ""))
        return
    if not args.market:
        parser.error("--market is required for ingestion")
    if args.publish:
        missing = [name for name in STORAGE_SETTINGS if not os.environ.get(name, "").strip()]
        if missing:
            parser.error("Missing Storage publishing settings: " + ", ".join(missing))
    # Validate every selected market before moving any live manifest.
    markets = FIRST_PULL if args.market == "pilot" else (args.market,)
    if args.extract_dir:
        if os.environ.get("NETLIFY") or os.environ.get("CONTEXT") in {"production", "deploy-preview", "branch-deploy"}:
            parser.error("OSM extracts must run on an external ingestion runner")
        from extract import extract_markets

        entries = [load_market(slug, request) for slug in markets]
        snapshots = [
            build_snapshot(item[0]["slug"], args.output, item)
            for item in extract_markets(entries, args.extract_dir, CATEGORIES)
        ]
    else:
        snapshots = [build_snapshot(slug, args.output) for slug in markets]
    if args.publish:
        for snapshot in snapshots:
            publish(*snapshot)


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        sys.exit(f"External directory request failed with HTTP {error.code}")
    except ValueError as error:
        sys.exit(str(error))
