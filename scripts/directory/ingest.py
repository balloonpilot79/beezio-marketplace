"""Fetch an approved market externally, build static packs, and optionally publish."""

import argparse
import hashlib
import json
import os
import random
import re
import sys
import time
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

from shapely.geometry import Point
from shapely.prepared import prep

from markets import ESTIMATES, PILOT, VINTAGE, eligible_places, load_market

LICENSE = "https://www.openstreetmap.org/copyright"
OVERPASS = "https://overpass.private.coffee/api/interpreter"
CATEGORIES = {
    "amenity": {
        "restaurants": ("restaurant", "cafe", "fast_food", "ice_cream", "pub", "bar", "biergarten", "food_court"),
        "automotive": ("fuel", "car_wash", "car_rental"),
        "services": ("bank", "veterinary", "dentist", "clinic", "pharmacy"),
        "things-to-do": ("cinema", "theatre", "arts_centre", "bowling_alley"),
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
    "tourism": {"things-to-do": ("museum", "gallery", "zoo", "aquarium", "theme_park", "hotel", "motel")},
    "leisure": {"things-to-do": ("golf_course", "miniature_golf", "fitness_centre", "escape_game", "water_park")},
}
PAGE_BYTES = 40_000
PAGE_ROWS = 50


def request(url, data=None, headers=None, method=None, *, attempts=3):
    request_headers = {"User-Agent": "BeezioDirectory/1.0 (+https://beezio.co)", **(headers or {})}
    for attempt in range(attempts):
        try:
            with urlopen(Request(url, data, request_headers, method=method), timeout=85) as response:
                payload = response.read(25_000_001)
                if len(payload) > 25_000_000:
                    raise ValueError("External directory response is too large")
                return payload
        except HTTPError as error:
            if error.code not in {429, 502, 503, 504} or attempt == attempts - 1:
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


def fetch_overpass(boundary):
    if os.environ.get("NETLIFY") or os.environ.get("CONTEXT") in {"production", "deploy-preview", "branch-deploy"}:
        raise RuntimeError("Overpass must run on an external ingestion runner")
    west, south, east, north = boundary.bounds
    bbox = f"{south:.6f},{west:.6f},{north:.6f},{east:.6f}"
    clauses = []
    for key, categories in CATEGORIES.items():
        values = "|".join(value for options in categories.values() for value in options)
        clauses.append(f'nwr["name"]["{key}"~"^({values})$"]({bbox});')
    query = "[out:json][timeout:60];(" + "".join(clauses) + ");out meta center;"
    endpoint = os.environ.get("DIRECTORY_OVERPASS_URL") or OVERPASS
    if urlsplit(endpoint).scheme != "https":
        raise ValueError("Overpass requires an HTTPS endpoint")
    body = request(endpoint, urlencode({"data": query}).encode())
    try:
        return json.loads(body)
    except json.JSONDecodeError as error:
        raise ValueError("Overpass did not return a complete JSON response") from error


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
        categories = list(dict.fromkeys(
            category for tag, groups in CATEGORIES.items()
            for category, values in groups.items() if tags.get(tag) in values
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
    manifest = {
        "schema_version": 1,
        "version": version,
        "market": market,
        "listing_count": len(records),
        "fetched_at": fetched_at,
        "attribution": "© OpenStreetMap contributors",
        "license_url": LICENSE,
        "categories": categories,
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

    def read(self, bucket, path):
        return request(self.url(bucket, path), headers=self.headers)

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
        if self.read(bucket, path) != data:
            raise ValueError(f"Storage verification failed: {path}")


def publish(market, artifacts, manifest, source, raw):
    storage = DirectoryStorage()
    root = f"v1/{market['slug']}"
    manifest_path = f"{root}/manifest.json"
    try:
        previous = json.loads(storage.read("directory-public", manifest_path))
    except HTTPError as error:
        if error.code != 404 and not (error.code == 400 and json.loads(error.read()).get("statusCode") == "404"):
            raise
        previous = None
    if previous:
        if previous["fetched_at"] > manifest["fetched_at"]:
            raise ValueError("A newer market manifest is already live")
        if manifest["listing_count"] < 0.7 * previous["listing_count"]:
            raise ValueError("Listing count fell by more than 30%; prior manifest kept")
    private_root = f"osm/{VINTAGE}/{market['slug']}/{manifest['version']}"
    storage.write("directory-source", f"{private_root}/normalized.json", source)
    storage.write("directory-source", f"{private_root}/raw.json", raw)
    for path, body in artifacts.items():
        storage.write("directory-public", f"{root}/{path}", body)
    # The external publisher workflow serializes all writes to this pointer.
    storage.write("directory-public", manifest_path, encode(manifest), manifest=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--market", choices=PILOT)
    parser.add_argument("--registry", action="store_true", help="Generate the national incorporated-place eligibility file")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--publish", action="store_true")
    args = parser.parse_args()
    if args.registry:
        if args.market or args.publish:
            parser.error("--registry is a local eligibility export")
        places = eligible_places(request(f"{ESTIMATES}/sub-est{VINTAGE}.csv"))
        if not places:
            raise ValueError("National eligibility export is empty")
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "incorporated-places.json").write_bytes(
            encode({"vintage": VINTAGE, "places": [{"geoid": key, **row} for key, row in sorted(places.items())]})
        )
        print(f"Wrote {len(places)} eligible incorporated places")
        return
    if not args.market:
        parser.error("--market is required for ingestion")
    market, boundary = load_market(args.market, request)
    fetched_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    payload = fetch_overpass(boundary)
    records = normalize(payload, market, boundary, fetched_at)
    artifacts, manifest, source = make_artifacts(market, records, fetched_at)
    public = args.output / "public" / "v1" / args.market
    for path, data in artifacts.items():
        destination = public / path
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(data)
    (public / "manifest.json").write_bytes(encode(manifest))
    if args.publish:
        publish(market, artifacts, manifest, source, encode(payload))
    print(f"{args.market}: {len(records)} listings across {len(manifest['categories'])} categories")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as error:
        sys.exit(f"External directory request failed with HTTP {error.code}")
    except ValueError as error:
        sys.exit(str(error))
