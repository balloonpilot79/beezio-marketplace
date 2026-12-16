"""Version-bound discovery index: only public record IDs and positions, no contact data."""
import json
import re
from town_seo import SOURCE_ID, fingerprint

def build_business_index(manifest, read_page):
    market = manifest["market"]
    slug, name, state = market["slug"], market["name"], market["state"]
    version = manifest["version"]
    if not re.fullmatch(r"[a-f0-9]{24}", version):
        raise ValueError("Invalid business snapshot version")
    listings, identities = {}, set()
    for category, group in sorted(manifest["categories"].items()):
        if not re.fullmatch(r"[a-z-]+", category):
            raise ValueError("Invalid business category")
        for page, path in enumerate(group["pages"], start=1):
            if path != f"{version}/{category}/{page}.json" or page > 1000:
                raise ValueError("Invalid business page path")
            for row in json.loads(read_page(path)):
                if not isinstance(row, dict):
                    continue
                source, label, address = row.get("id"), row.get("name"), row.get("address") or {}
                if not (isinstance(source, str) and SOURCE_ID.fullmatch(source) and len(source) <= 29
                        and isinstance(label, str) and fingerprint(label) and isinstance(address, dict)):
                    continue
                if source in listings:
                    continue
                street = address.get("line1")
                key = (fingerprint(label), fingerprint(street) if isinstance(street, str) else "")
                indexable = bool(key[1] and key not in identities and address.get("city") == name and address.get("region") == state)
                if indexable:
                    identities.add(key)
                listings[source] = [category, page, indexable]
    return {"schema": 1, "slug": slug, "version": version, "listings": listings}

BUCKET = "directory-public"
SITEMAP_CATALOG = "v1/business-seo-sitemap/manifest.json"
MAX_JSON_BYTES = 95_000  # directory-public Storage bucket enforces 100,000.


def business_bucket(source_id, buckets):
    index = 0
    for char in source_id:
        index = (index * 33 + ord(char)) % buckets
    return index


def business_objects(index, encode):
    base = "business-index"
    whole = encode(index)
    if len(whole) <= MAX_JSON_BYTES:
        return {f"{base}.json": whole}
    for buckets in (2, 4, 8, 16, 32, 64, 128):
        shards = [{} for _ in range(buckets)]
        for source_id, record in index["listings"].items():
            shards[business_bucket(source_id, buckets)][source_id] = record
        files = {f"{base}-{i}.json": encode({**index, "listings": rows}) for i, rows in enumerate(shards)}
        if all(len(body) <= MAX_JSON_BYTES for body in files.values()):
            ready = sum(row[2] for row in index["listings"].values())
            # The index only becomes discoverable once every immutable shard
            # is in place. Keep the collector pointer last in insertion order.
            return {**files, f"{base}.json": encode({
                "schema": 2, "slug": index["slug"], "version": index["version"],
                "buckets": buckets, "ready": ready,
            })}
    raise ValueError("Business locator exceeds safe shard budget")


def _read_optional(storage, path):
    from urllib.error import HTTPError
    from ingest import storage_missing
    try:
        return json.loads(storage.read(BUCKET, path, fresh=True))
    except HTTPError as error:
        if storage_missing(error):
            return None
        raise


def state_path(state):
    if not re.fullmatch(r"[A-Z]{2}", state):
        raise ValueError("Invalid business sitemap state")
    return f"v1/business-seo-sitemap-{state.lower()}/manifest.json"


def read_catalog(storage, state):
    from town_seo import SLUG
    document = _read_optional(storage, state_path(state))
    if document is None:
        return {"schema": 2, "towns": {}, "processed": {}}
    if document.get("schema") != 2 or not all(isinstance(document.get(key), dict) for key in ("towns", "processed")):
        raise ValueError("Invalid business sitemap state catalog")
    for key in ("towns", "processed"):
        if any(not (SLUG.fullmatch(slug) and slug.endswith("-" + state.lower()) and isinstance(version, str)
                    and re.fullmatch(r"[a-f0-9]{24}", version)) for slug, version in document[key].items()):
            raise ValueError("Invalid market in business sitemap catalog")
    return document


def write_catalog(storage, state, catalog):
    from ingest import encode
    root = _read_optional(storage, SITEMAP_CATALOG)
    if root is None:
        root = {"schema": 2, "states": {}}
    if root.get("schema") != 2 or not isinstance(root.get("states"), dict):
        raise ValueError("Invalid business sitemap root catalog")
    ready = len(catalog["towns"])
    encoded = encode(catalog)
    if len(encoded) > MAX_JSON_BYTES:
        raise ValueError("Business sitemap state catalog exceeds Storage limit")
    storage.write(BUCKET, state_path(state), encoded, manifest=True)
    if root["states"].get(state, 0) != ready:
        if ready:
            root["states"][state] = ready
        else:
            root["states"].pop(state, None)
        storage.write(BUCKET, SITEMAP_CATALOG, encode(root), manifest=True)


def record_ready_market(storage, index, catalog=None):
    # Invoke only after the public town pointer is written. The existing
    # directory publication concurrency group serializes this merge.
    slug, version = index["slug"], index["version"]
    state = slug[-2:].upper()
    write_now = catalog is None
    if write_now:
        catalog = read_catalog(storage, state)
    active = any(row[2] for row in index["listings"].values())
    previous = (catalog["towns"].get(slug), catalog["processed"].get(slug))
    if active:
        catalog["towns"][slug] = version
    else:
        catalog["towns"].pop(slug, None)
    catalog["processed"][slug] = version
    changed = previous != (catalog["towns"].get(slug), version)
    if write_now and changed:
        write_catalog(storage, state, catalog)
    return changed
